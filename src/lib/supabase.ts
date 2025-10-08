import { supabase } from "@/integrations/supabase/client";

export const getCurrentUser = async () => {
  const { data: { session } } = await supabase.auth.getSession();
  return session?.user || null;
};

export const getCurrentProfile = async () => {
  const user = await getCurrentUser();
  if (!user) return null;

  const { data } = await supabase
    .from('profiles')
    .select('*, user_roles(role)')
    .eq('id', user.id)
    .single();

  return data;
};

export const signOut = async () => {
  await supabase.auth.signOut();
};
