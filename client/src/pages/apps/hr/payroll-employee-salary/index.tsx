import PageBreadcrumb from '@/components/PageBreadcrumb';
import Salary from './components/Salary';
import PageMeta from '@/components/PageMeta';

const Index = () => {
  return (
    <>
      <PageMeta title="Employee Salary" />
      <main>
        <PageBreadcrumb title="Employee Salary" subtitle="Menu" />
        <Salary />
      </main>
    </>
  );
};

export default Index;
