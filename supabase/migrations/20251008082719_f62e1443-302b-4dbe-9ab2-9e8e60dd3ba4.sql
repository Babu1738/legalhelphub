-- Enable PostGIS extension for geolocation
CREATE EXTENSION IF NOT EXISTS postgis;

-- Enable pgcrypto for UUID generation
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- User role enum
CREATE TYPE public.app_role AS ENUM ('citizen', 'lawyer', 'admin');

-- Request status enum
CREATE TYPE public.request_status AS ENUM ('open', 'assigned', 'completed', 'cancelled');

-- Verification status enum
CREATE TYPE public.verification_status AS ENUM ('pending', 'approved', 'rejected');

-- User profiles table (maps to auth.users)
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT,
  role app_role NOT NULL DEFAULT 'citizen',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Lawyer profiles table
CREATE TABLE public.lawyer_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  license_number TEXT NOT NULL,
  specializations TEXT[] DEFAULT ARRAY[]::TEXT[],
  bio TEXT,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  rating_avg DECIMAL(2,1) DEFAULT 0.0,
  rating_count INTEGER DEFAULT 0,
  location GEOGRAPHY(POINT, 4326),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id)
);

-- Help requests table
CREATE TABLE public.requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  citizen_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  location GEOGRAPHY(POINT, 4326) NOT NULL,
  radius INTEGER NOT NULL DEFAULT 10,
  status request_status NOT NULL DEFAULT 'open',
  assigned_lawyer_id UUID REFERENCES public.lawyer_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  accepted_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ
);

-- Messages table for chat
CREATE TABLE public.messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES public.requests(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Reviews table
CREATE TABLE public.reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES public.requests(id) ON DELETE CASCADE,
  citizen_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  lawyer_id UUID NOT NULL REFERENCES public.lawyer_profiles(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
  comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(request_id)
);

-- Verifications table for admin workflow
CREATE TABLE public.verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lawyer_id UUID NOT NULL REFERENCES public.lawyer_profiles(id) ON DELETE CASCADE,
  admin_id UUID REFERENCES public.profiles(id),
  status verification_status NOT NULL DEFAULT 'pending',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- User roles table (CRITICAL for security - separate from profiles)
CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role app_role NOT NULL,
  UNIQUE(user_id, role)
);

-- Enable Row Level Security
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lawyer_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- Security definer function to check user roles
CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role app_role)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id
      AND role = _role
  )
$$;

-- RLS Policies for profiles
CREATE POLICY "Users can view all profiles"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (TRUE);

CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id);

CREATE POLICY "Users can insert own profile"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = id);

-- RLS Policies for lawyer_profiles
CREATE POLICY "Anyone can view verified lawyers"
  ON public.lawyer_profiles FOR SELECT
  TO authenticated
  USING (is_verified = TRUE OR user_id = auth.uid());

CREATE POLICY "Lawyers can update own profile"
  ON public.lawyer_profiles FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Lawyers can insert own profile"
  ON public.lawyer_profiles FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

-- RLS Policies for requests
CREATE POLICY "Citizens can view own requests"
  ON public.requests FOR SELECT
  TO authenticated
  USING (
    citizen_id = auth.uid() OR 
    assigned_lawyer_id IN (SELECT id FROM public.lawyer_profiles WHERE user_id = auth.uid())
  );

CREATE POLICY "Citizens can create requests"
  ON public.requests FOR INSERT
  TO authenticated
  WITH CHECK (citizen_id = auth.uid());

CREATE POLICY "Citizens can update own requests"
  ON public.requests FOR UPDATE
  TO authenticated
  USING (citizen_id = auth.uid());

CREATE POLICY "Lawyers can update assigned requests"
  ON public.requests FOR UPDATE
  TO authenticated
  USING (assigned_lawyer_id IN (SELECT id FROM public.lawyer_profiles WHERE user_id = auth.uid()));

-- RLS Policies for messages
CREATE POLICY "Users can view messages in their requests"
  ON public.messages FOR SELECT
  TO authenticated
  USING (
    request_id IN (
      SELECT id FROM public.requests 
      WHERE citizen_id = auth.uid() 
        OR assigned_lawyer_id IN (SELECT id FROM public.lawyer_profiles WHERE user_id = auth.uid())
    )
  );

CREATE POLICY "Users can send messages in their requests"
  ON public.messages FOR INSERT
  TO authenticated
  WITH CHECK (
    sender_id = auth.uid() AND
    request_id IN (
      SELECT id FROM public.requests 
      WHERE citizen_id = auth.uid() 
        OR assigned_lawyer_id IN (SELECT id FROM public.lawyer_profiles WHERE user_id = auth.uid())
    )
  );

-- RLS Policies for reviews
CREATE POLICY "Anyone can view reviews"
  ON public.reviews FOR SELECT
  TO authenticated
  USING (TRUE);

CREATE POLICY "Citizens can create reviews for their requests"
  ON public.reviews FOR INSERT
  TO authenticated
  WITH CHECK (citizen_id = auth.uid());

-- RLS Policies for verifications
CREATE POLICY "Admins can view all verifications"
  ON public.verifications FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Lawyers can view own verifications"
  ON public.verifications FOR SELECT
  TO authenticated
  USING (lawyer_id IN (SELECT id FROM public.lawyer_profiles WHERE user_id = auth.uid()));

CREATE POLICY "Admins can update verifications"
  ON public.verifications FOR UPDATE
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "System can create verifications"
  ON public.verifications FOR INSERT
  TO authenticated
  WITH CHECK (TRUE);

-- RLS Policies for user_roles
CREATE POLICY "Users can view own roles"
  ON public.user_roles FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "System can insert roles"
  ON public.user_roles FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

-- Function to handle new user creation
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, name, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'name', 'User'),
    COALESCE((NEW.raw_user_meta_data->>'role')::app_role, 'citizen')
  );
  
  -- Insert role into user_roles table
  INSERT INTO public.user_roles (user_id, role)
  VALUES (
    NEW.id,
    COALESCE((NEW.raw_user_meta_data->>'role')::app_role, 'citizen')
  );
  
  RETURN NEW;
END;
$$;

-- Trigger for new user creation
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Function to update updated_at timestamp
CREATE OR REPLACE FUNCTION public.update_updated_at()
RETURNS TRIGGER
LANGUAGE PLPGSQL
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- Triggers for updated_at
CREATE TRIGGER update_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE TRIGGER update_lawyer_profiles_updated_at
  BEFORE UPDATE ON public.lawyer_profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

CREATE TRIGGER update_verifications_updated_at
  BEFORE UPDATE ON public.verifications
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- Function to update lawyer ratings when a review is added
CREATE OR REPLACE FUNCTION public.update_lawyer_rating()
RETURNS TRIGGER
LANGUAGE PLPGSQL
AS $$
BEGIN
  UPDATE public.lawyer_profiles
  SET 
    rating_avg = (
      SELECT AVG(rating)::DECIMAL(2,1)
      FROM public.reviews
      WHERE lawyer_id = NEW.lawyer_id
    ),
    rating_count = (
      SELECT COUNT(*)
      FROM public.reviews
      WHERE lawyer_id = NEW.lawyer_id
    )
  WHERE id = NEW.lawyer_id;
  
  RETURN NEW;
END;
$$;

-- Trigger to update ratings
CREATE TRIGGER update_lawyer_rating_on_review
  AFTER INSERT ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.update_lawyer_rating();

-- Enable realtime for messages table
ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
ALTER PUBLICATION supabase_realtime ADD TABLE public.requests;