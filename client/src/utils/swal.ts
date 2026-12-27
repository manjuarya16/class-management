import Swal from 'sweetalert2';
import 'sweetalert2/dist/sweetalert2.min.css';
import deleteImg from '@/assets/images/delete.png';

/**
 * Top-end Toast notification for success / info / warning / error messages
 */
const Toast = Swal.mixin({
  toast: true,
  position: 'top-end',
  showConfirmButton: false,
  timer: 3000,
  timerProgressBar: true,
  didOpen: (toast) => {
    toast.onmouseenter = Swal.stopTimer;
    toast.onmouseleave = Swal.resumeTimer;
  },
  customClass: {
    popup: 'rounded-xl shadow-lg border border-default-200 bg-white dark:bg-default-50 text-default-800 !py-2.5 !px-4 text-sm font-medium',
    timerProgressBar: 'bg-primary',
  },
});

export const showToast = (title: string, text?: string, icon: 'success' | 'error' | 'warning' | 'info' = 'success') => {
  return Toast.fire({
    icon,
    title: text ? `${title}: ${text}` : title,
  });
};

/**
 * Toast success message
 */
export const showSuccess = (title: string, text?: string) => {
  return showToast(title, text, 'success');
};

/**
 * Toast error message
 */
export const showError = (title: string, text?: string) => {
  return showToast(title, text, 'error');
};

/**
 * Toast warning message
 */
export const showWarning = (title: string, text?: string) => {
  return showToast(title, text, 'warning');
};

/**
 * Theme-styled Delete / Action Confirmation Dialog via SweetAlert fallback
 */
export const showConfirm = async (
  title: string = 'Are you sure?',
  text: string = 'Are you certain you want to delete this record?',
  confirmButtonText: string = 'Yes,Delete It!'
): Promise<boolean> => {
  const result = await Swal.fire({
    html: `
      <div class="text-center px-2 py-1">
        <img src="${deleteImg}" alt="" class="size-12 mx-auto" />
        <div class="mt-4 text-center">
          <h5 class="mb-1 text-lg font-semibold text-default-800">${title}</h5>
          <p class="text-default-500 text-sm font-normal">${text}</p>
        </div>
      </div>
    `,
    showCloseButton: true,
    showCancelButton: true,
    reverseButtons: true, // Puts Cancel on the left, Confirm on the right
    confirmButtonText,
    cancelButtonText: 'Cancel',
    buttonsStyling: false,
    focusCancel: true,
    customClass: {
      popup: 'rounded-xl shadow-2xl border border-default-200 bg-white dark:bg-default-50 p-6 max-w-sm w-full',
      closeButton: '!text-default-400 hover:!text-default-800 !top-3 !end-3 !size-6 !outline-none',
      actions: 'mt-5 flex gap-2 justify-center w-full',
      cancelButton: 'btn text-danger bg-transparent hover:bg-danger/10 px-4 py-2 font-medium transition cursor-pointer',
      confirmButton: 'btn bg-danger text-white hover:opacity-90 px-4 py-2 font-medium rounded transition cursor-pointer shadow-sm',
    },
  });

  return result.isConfirmed;
};

export { Swal };
export default Swal;
