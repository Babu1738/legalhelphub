import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Users, CheckCircle2, XCircle, Clock, Shield } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";

interface AdminDashboardProps {
  profile: any;
}

const AdminDashboard = ({ profile }: AdminDashboardProps) => {
  const [pendingVerifications, setPendingVerifications] = useState<any[]>([]);
  const [stats, setStats] = useState({
    totalUsers: 0,
    verifiedLawyers: 0,
    pendingVerifications: 0,
    activeRequests: 0,
  });

  useEffect(() => {
    loadPendingVerifications();
    loadStats();
  }, []);

  const loadPendingVerifications = async () => {
    try {
      const { data, error } = await supabase
        .from('verifications')
        .select(`
          *,
          lawyer:lawyer_profiles(
            *,
            user:profiles(name, email, phone)
          )
        `)
        .eq('status', 'pending')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setPendingVerifications(data || []);
    } catch (error: any) {
      console.error('Error loading verifications:', error);
    }
  };

  const loadStats = async () => {
    try {
      const [users, lawyers, verifications, requests] = await Promise.all([
        supabase.from('profiles').select('id', { count: 'exact', head: true }),
        supabase.from('lawyer_profiles').select('id', { count: 'exact', head: true }).eq('is_verified', true),
        supabase.from('verifications').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        supabase.from('requests').select('id', { count: 'exact', head: true }).eq('status', 'open'),
      ]);

      setStats({
        totalUsers: users.count || 0,
        verifiedLawyers: lawyers.count || 0,
        pendingVerifications: verifications.count || 0,
        activeRequests: requests.count || 0,
      });
    } catch (error: any) {
      console.error('Error loading stats:', error);
    }
  };

  const handleVerification = async (verificationId: string, lawyerId: string, status: 'approved' | 'rejected', notes?: string) => {
    try {
      // Update verification
      const { error: verError } = await supabase
        .from('verifications')
        .update({
          status,
          notes,
          admin_id: profile.id,
          updated_at: new Date().toISOString()
        })
        .eq('id', verificationId);

      if (verError) throw verError;

      // Update lawyer profile if approved
      if (status === 'approved') {
        const { error: lawyerError } = await supabase
          .from('lawyer_profiles')
          .update({ is_verified: true })
          .eq('id', lawyerId);

        if (lawyerError) throw lawyerError;
      }

      toast({
        title: status === 'approved' ? "Lawyer verified" : "Verification rejected",
        description: `The lawyer has been ${status}.`,
      });

      loadPendingVerifications();
      loadStats();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Stats */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Total Users</p>
                <p className="text-3xl font-bold">{stats.totalUsers}</p>
              </div>
              <Users className="w-8 h-8 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Verified Lawyers</p>
                <p className="text-3xl font-bold text-success">{stats.verifiedLawyers}</p>
              </div>
              <Shield className="w-8 h-8 text-success" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Pending Verifications</p>
                <p className="text-3xl font-bold text-accent">{stats.pendingVerifications}</p>
              </div>
              <Clock className="w-8 h-8 text-accent" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Active Requests</p>
                <p className="text-3xl font-bold text-emergency">{stats.activeRequests}</p>
              </div>
              <Clock className="w-8 h-8 text-emergency" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Pending Verifications */}
      <div>
        <h2 className="text-2xl font-bold mb-4">Pending Lawyer Verifications</h2>
        {pendingVerifications.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center text-muted-foreground">
              <CheckCircle2 className="w-12 h-12 mx-auto mb-4 opacity-50" />
              <p>No pending verifications. Great job!</p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4">
            {pendingVerifications.map((verification) => (
              <Card key={verification.id}>
                <CardHeader>
                  <div className="flex items-start justify-between">
                    <div>
                      <CardTitle>{verification.lawyer.user.name}</CardTitle>
                      <CardDescription className="mt-1">
                        {verification.lawyer.user.email}
                      </CardDescription>
                    </div>
                    <Badge variant="secondary">
                      <Clock className="w-3 h-3 mr-1" />
                      Pending
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <p className="text-sm text-muted-foreground">License Number</p>
                      <p className="font-medium">{verification.lawyer.license_number}</p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground">Phone</p>
                      <p className="font-medium">{verification.lawyer.user.phone || 'N/A'}</p>
                    </div>
                  </div>
                  {verification.lawyer.bio && (
                    <div>
                      <p className="text-sm text-muted-foreground mb-1">Bio</p>
                      <p className="text-sm">{verification.lawyer.bio}</p>
                    </div>
                  )}
                  <div className="flex gap-2 pt-4">
                    <Button
                      onClick={() => handleVerification(verification.id, verification.lawyer.id, 'approved')}
                      className="bg-success hover:bg-success/90 text-success-foreground"
                    >
                      <CheckCircle2 className="w-4 h-4 mr-2" />
                      Approve
                    </Button>
                    <Button
                      variant="destructive"
                      onClick={() => handleVerification(verification.id, verification.lawyer.id, 'rejected')}
                    >
                      <XCircle className="w-4 h-4 mr-2" />
                      Reject
                    </Button>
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

export default AdminDashboard;
