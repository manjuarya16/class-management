import type { ReactNode } from 'react';

interface DefaultLayoutProps {
  children?: ReactNode;
}

const DefaultLayout = ({ children }: DefaultLayoutProps) => {
  return <div className="auth-wrapper min-h-screen">{children}</div>;
};

export default DefaultLayout;
