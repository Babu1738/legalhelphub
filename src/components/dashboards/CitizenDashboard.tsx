import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertCircle, MapPin, MessageSquare, Clock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";

interface CitizenDashboardProps {
  profile: any;
}

const CitizenDashboard = ({ profile }: CitizenDashboardProps) => {
  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    loadRequests();
  }, [profile]);

  const loadRequests = async () => {
    try {
      const { data, error } = await supabase
        .from('requests')
        .select(`
          *,
          assigned_lawyer:lawyer_profiles(
            user:profiles(name)
          )
        `)
        .eq('citizen_id', profile.id)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setRequests(data || []);
    } catch (error: any) {
      console.error('Error loading requests:', error);
    }
  };

  const handleCreateRequest = async () => {
    setLoading(true);
    try {
      if (!navigator.geolocation) {
        throw new Error("Geolocation is not supported by your browser");
      }

      navigator.geolocation.getCurrentPosition(
        async (position) => {
          const { latitude, longitude } = position.coords;

          const { data, error } = await supabase
            .from('requests')
            .insert({
              citizen_id: profile.id,
              location: `POINT(${longitude} ${latitude})`,
              radius: 10,
              status: 'open'
            })
            .select()
            .single();

          if (error) throw error;

          toast({
            title: "Help request created",
            description: "Looking for nearby lawyers...",
          });

          loadRequests();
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

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'open': return 'text-emergency';
      case 'assigned': return 'text-accent';
      case 'completed': return 'text-success';
      default: return 'text-muted-foreground';
    }
  };

  return (
    <div className="space-y-6">
      {/* Welcome Section */}
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">Welcome back, {profile.name}</CardTitle>
          <CardDescription>
            Need legal help? Connect with verified lawyers nearby instantly
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button 
            onClick={handleCreateRequest} 
            disabled={loading}
            className="bg-emergency hover:bg-emergency/90 text-emergency-foreground"
            size="lg"
          >
            <AlertCircle className="w-5 h-5 mr-2" />
            {loading ? "Creating request..." : "Request Help Now"}
          </Button>
        </CardContent>
      </Card>

      {/* Active Requests */}
      <div>
        <h2 className="text-xl font-semibold mb-4">Your Requests</h2>
        {requests.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center text-muted-foreground">
              <MapPin className="w-12 h-12 mx-auto mb-4 opacity-50" />
              <p>No requests yet. Click "Request Help Now" to get started.</p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4">
            {requests.map((request) => (
              <Card key={request.id}>
                <CardContent className="pt-6">
                  <div className="flex items-start justify-between">
                    <div className="space-y-2 flex-1">
                      <div className="flex items-center gap-2">
                        <Clock className="w-4 h-4 text-muted-foreground" />
                        <span className="text-sm text-muted-foreground">
                          {new Date(request.created_at).toLocaleString()}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`font-semibold capitalize ${getStatusColor(request.status)}`}>
                          {request.status}
                        </span>
                      </div>
                      {request.assigned_lawyer && (
                        <div className="flex items-center gap-2 text-sm">
                          <MessageSquare className="w-4 h-4" />
                          <span>Lawyer: {request.assigned_lawyer.user.name}</span>
                        </div>
                      )}
                    </div>
                    {request.status === 'assigned' && (
                      <Button size="sm">
                        <MessageSquare className="w-4 h-4 mr-2" />
                        Open Chat
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default CitizenDashboard;
