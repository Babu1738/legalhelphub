import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, AlertCircle, Star, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";

interface LawyerDashboardProps {
  profile: any;
}

const LawyerDashboard = ({ profile }: LawyerDashboardProps) => {
  const [lawyerProfile, setLawyerProfile] = useState<any>(null);
  const [licenseNumber, setLicenseNumber] = useState("");
  const [bio, setBio] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    loadLawyerProfile();
  }, [profile]);

  const loadLawyerProfile = async () => {
    try {
      const { data, error } = await supabase
        .from('lawyer_profiles')
        .select('*')
        .eq('user_id', profile.id)
        .single();

      if (data) {
        setLawyerProfile(data);
        setLicenseNumber(data.license_number || "");
        setBio(data.bio || "");
      }
    } catch (error: any) {
      console.error('Error loading lawyer profile:', error);
    }
  };

  const handleCreateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (!navigator.geolocation) {
        throw new Error("Geolocation is required to create your profile");
      }

      navigator.geolocation.getCurrentPosition(
        async (position) => {
          const { latitude, longitude } = position.coords;

          const { data, error } = await supabase
            .from('lawyer_profiles')
            .insert({
              user_id: profile.id,
              license_number: licenseNumber,
              bio: bio,
              location: `POINT(${longitude} ${latitude})`,
            })
            .select()
            .single();

          if (error) throw error;

          // Create verification request
          await supabase
            .from('verifications')
            .insert({
              lawyer_id: data.id,
              status: 'pending'
            });

          toast({
            title: "Profile created",
            description: "Your profile has been submitted for verification.",
          });

          loadLawyerProfile();
        },
        (error) => {
          throw new Error("Unable to get your location. Please enable location services.");
        }
      );
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  if (!lawyerProfile) {
    return (
      <div className="max-w-2xl mx-auto">
        <Card>
          <CardHeader>
            <CardTitle>Create Your Lawyer Profile</CardTitle>
            <CardDescription>
              Complete your profile to start accepting client requests
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateProfile} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="license">License Number</Label>
                <Input
                  id="license"
                  value={licenseNumber}
                  onChange={(e) => setLicenseNumber(e.target.value)}
                  placeholder="Enter your license number"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="bio">Professional Bio</Label>
                <Textarea
                  id="bio"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Tell clients about your experience and specializations"
                  rows={5}
                  required
                />
              </div>
              <div className="bg-muted p-4 rounded-lg">
                <p className="text-sm text-muted-foreground">
                  <AlertCircle className="w-4 h-4 inline mr-2" />
                  Your location will be used to match you with nearby clients. Make sure location services are enabled.
                </p>
              </div>
              <Button type="submit" disabled={loading} className="w-full">
                {loading ? "Creating profile..." : "Create Profile"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Status Card */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>Profile Status</CardTitle>
            {lawyerProfile.is_verified ? (
              <Badge className="bg-success text-success-foreground">
                <CheckCircle2 className="w-4 h-4 mr-1" />
                Verified
              </Badge>
            ) : (
              <Badge variant="secondary">
                <AlertCircle className="w-4 h-4 mr-1" />
                Pending Verification
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <p className="text-sm text-muted-foreground">License Number</p>
            <p className="font-medium">{lawyerProfile.license_number}</p>
          </div>
          {lawyerProfile.rating_count > 0 && (
            <div>
              <p className="text-sm text-muted-foreground">Rating</p>
              <div className="flex items-center gap-2">
                <Star className="w-5 h-5 fill-accent text-accent" />
                <span className="font-medium">{lawyerProfile.rating_avg}</span>
                <span className="text-sm text-muted-foreground">
                  ({lawyerProfile.rating_count} reviews)
                </span>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {!lawyerProfile.is_verified && (
        <Card className="border-accent">
          <CardContent className="pt-6">
            <div className="flex items-start gap-4">
              <AlertCircle className="w-6 h-6 text-accent flex-shrink-0 mt-1" />
              <div>
                <h3 className="font-semibold mb-1">Verification Pending</h3>
                <p className="text-sm text-muted-foreground">
                  Your profile is under review by our admin team. You'll be able to accept client requests once verified.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {lawyerProfile.is_verified && (
        <Card>
          <CardHeader>
            <CardTitle>Available Requests</CardTitle>
            <CardDescription>Accept requests from clients nearby</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground">No pending requests at the moment.</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default LawyerDashboard;
