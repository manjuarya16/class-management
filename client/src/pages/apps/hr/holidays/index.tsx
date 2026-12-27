import PageBreadcrumb from '@/components/PageBreadcrumb';
import PageMeta from '@/components/PageMeta';
import HoliyDays from './components/HoliyDays';

const Index = () => {
  return (
    <>
      <PageMeta title="Holidays" />
      <main>
        <PageBreadcrumb title="Holidays" subtitle="Menu" />
        <HoliyDays />
      </main>
    </>
  );
};

export default Index;
