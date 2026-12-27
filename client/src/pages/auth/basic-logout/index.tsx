import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store';

const Index = () => {
  const logout = useAuthStore((state) => state.logout);
  const navigate = useNavigate();

  useEffect(() => {
    logout();
    navigate('/auth/login', { replace: true });
  }, [logout, navigate]);

  return null;
};

export default Index;
