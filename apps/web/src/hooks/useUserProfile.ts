import { useEffect, useState } from 'react';

export interface UserProfile {
  externalId: string;
  displayName: string;
  score: number;
  avatarUrl?: string;
  createdAt: string;
}

export const useUserProfile = (userId?: string) => {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchUserProfile = async () => {
      if (!userId) {
        setProfile(null);
        return;
      }

      setLoading(true);
      setError(null);

      try {
        const serverUrl = import.meta.env.VITE_BACKEND_URL || '';
        const response = await fetch(`${serverUrl}/api/admin/users/${userId}`);
        
        if (!response.ok) {
          throw new Error('Failed to fetch user profile');
        }

        const data = await response.json();
        setProfile(data.user);
      } catch (err: any) {
        console.error('Failed to fetch user profile:', err);
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    fetchUserProfile();
  }, [userId]);

  return { profile, loading, error };
};