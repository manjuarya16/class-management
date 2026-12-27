type Pagedata = {
  title: string;
};
const PageMeta = ({ title }: Pagedata) => {
  let brandingName = 'Class Management';
  try {
    const stored = JSON.parse(localStorage.getItem('institutionBranding') || 'null');
    if (typeof stored?.branding_name === 'string' && stored.branding_name.trim()) {
      brandingName = stored.branding_name;
    }
  } catch {
    // Keep the fallback application name.
  }
  return (
    <title>
      {title
        ? `${title} | ${brandingName}`
        : brandingName}
    </title>
  );
};

export default PageMeta;
