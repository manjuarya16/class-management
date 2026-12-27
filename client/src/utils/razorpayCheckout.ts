export interface RazorpayCheckoutResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayCheckoutOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill?: {
    name?: string;
    email?: string;
  };
  theme?: {
    color: string;
  };
  handler: (response: RazorpayCheckoutResponse) => void;
  modal: {
    ondismiss: () => void;
  };
}

interface RazorpayFailure {
  error?: {
    description?: string;
    reason?: string;
  };
}

interface RazorpayCheckoutInstance {
  open: () => void;
  on: (event: 'payment.failed', handler: (response: RazorpayFailure) => void) => void;
}

interface RazorpayCheckoutConstructor {
  new (options: RazorpayCheckoutOptions): RazorpayCheckoutInstance;
}

declare global {
  interface Window {
    Razorpay?: RazorpayCheckoutConstructor;
  }
}

let scriptPromise: Promise<void> | null = null;

const loadRazorpayScript = (): Promise<void> => {
  if (window.Razorpay) return Promise.resolve();
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => {
      if (window.Razorpay) {
        resolve();
      } else {
        scriptPromise = null;
        reject(new Error('Razorpay Checkout could not be initialized.'));
      }
    };
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error('Unable to load Razorpay Checkout. Check your connection and try again.'));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
};

export const openRazorpayCheckout = async (
  options: Omit<RazorpayCheckoutOptions, 'handler' | 'modal'>
): Promise<RazorpayCheckoutResponse | null> => {
  await loadRazorpayScript();
  const Razorpay = window.Razorpay;
  if (!Razorpay) {
    throw new Error('Razorpay Checkout is unavailable.');
  }

  return new Promise<RazorpayCheckoutResponse | null>((resolve, reject) => {
    let settled = false;
    const checkout = new Razorpay({
      ...options,
      handler: response => {
        if (settled) return;
        settled = true;
        resolve(response);
      },
      modal: {
        ondismiss: () => {
          if (settled) return;
          settled = true;
          resolve(null);
        },
      },
    });

    checkout.on('payment.failed', response => {
      if (settled) return;
      settled = true;
      const message = response.error?.description || response.error?.reason;
      reject(new Error(message || 'The payment did not complete. You can try again.'));
    });
    checkout.open();
  });
};
