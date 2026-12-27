import { create } from 'zustand';
import { API } from '@/config';

interface OrganizationState {
  organization: any;
  loading: boolean;
  error: any;
  getOrganization: () => Promise<void>;
  getInstitutionProfile: () => Promise<void>;
  updateOrganization: (id: string, data: any) => Promise<void>;
}

export const useOrganizationStore = create<OrganizationState>((set) => ({
  organization: null,
  loading: false,
  error: null,

  getOrganization: async () => {
    try {
      set({ loading: true, error: null });
      const response = await API.get('/organization');
      set({
        organization: response.data.data?.[0] || response.data.data,
        loading: false,
      });
    } catch (error) {
      set({ error, loading: false });
    }
  },
  getInstitutionProfile: async () => {
    try {
      set({ loading: true, error: null });
      const response = await API.get('/organization/profile');
      const profile = response.data.data;
      if (profile) {
        const settings = profile.settings || {};
        const branding = {
          ...profile,
          branding_name:
            typeof settings.branding_name === 'string' && settings.branding_name.trim()
              ? settings.branding_name
              : profile.name,
          favicon_url:
            typeof settings.favicon_url === 'string'
              ? settings.favicon_url
              : '',
        };
        applyInstitutionBranding(branding);
        set({ loading: false });
      } else {
        set({ loading: false });
      }
    } catch (error) {
      set({ error, loading: false });
    }
  },

  updateOrganization: async (id: string, data: any) => {
    try {
      set({ loading: true, error: null });
      await API.put(`/organization/organizations/${id}`, data);
      set({ organization: data, loading: false });
    } catch (error) {
      set({ error, loading: false });
    }
  },
}));

export const applyInstitutionBranding = (branding: Record<string, unknown>, clearMissingFavicon = false) => {
  const brandingName = typeof branding.branding_name === 'string' && branding.branding_name.trim()
    ? branding.branding_name.trim()
    : typeof branding.institute_name === 'string' && branding.institute_name.trim()
      ? branding.institute_name.trim()
      : 'Institute';
  const normalized = {
    ...branding,
    branding_name: brandingName,
    logo_url: typeof branding.logo_url === 'string' ? branding.logo_url : '',
    favicon_url: typeof branding.favicon_url === 'string' ? branding.favicon_url : '',
  };
  localStorage.setItem('institutionBranding', JSON.stringify(normalized, (key, value) =>
    key === 'logo_url' || key === 'favicon_url' ? undefined : value));
  useOrganizationStore.setState({ organization: normalized });
  const faviconUrl = normalized.favicon_url || normalized.logo_url;
  if (faviconUrl) {
    let favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!favicon) {
      favicon = document.createElement('link');
      favicon.rel = 'icon';
      document.head.appendChild(favicon);
    }
    favicon.href = faviconUrl;
  } else if (clearMissingFavicon) {
    document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.remove();
  }
  document.title = brandingName;
};

export default useOrganizationStore;
