import type { ReactNode } from 'react';
import Footer from './Footer';
import Sidebar from './SideNav';
import Topbar from './topbar';
import Customizer from './customizer';

interface VerticalLayoutProps {
  children?: ReactNode;
}

const VerticalLayout = ({ children }: VerticalLayoutProps) => {
  return (
    <>
      <div className="wrapper">
        <Sidebar />
        <div className="page-content">
          <Topbar />
          {children}
          <Footer />
        </div>
      </div>
      <Customizer />
    </>
  );
};

export default VerticalLayout;
