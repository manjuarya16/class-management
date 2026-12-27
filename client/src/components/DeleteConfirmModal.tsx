import deleteImage from '@/assets/images/delete.png';
import { LuX } from 'react-icons/lu';

export type DeleteConfirmModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title?: string;
  description?: string;
  confirmText?: string;
  cancelText?: string;
  isLoading?: boolean;
};

export const DeleteConfirmModal = ({
  isOpen,
  onClose,
  onConfirm,
  title = 'Are you sure?',
  description = 'Are you certain you want to delete this record?',
  confirmText = 'Yes,Delete It!',
  cancelText = 'Cancel',
  isLoading = false,
}: DeleteConfirmModalProps) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
      role="presentation"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="relative w-full max-w-sm rounded-xl border border-default-200 bg-white dark:bg-default-50 px-6 py-8 shadow-xl"
        role="alertdialog"
        aria-modal="true"
      >
        <button
          type="button"
          className="absolute right-3 top-3 size-5 text-default-800 hover:text-default-900 transition"
          aria-label="Close dialog"
          onClick={onClose}
        >
          <LuX className="size-5" />
        </button>
        <div className="text-center">
          <img src={deleteImage} alt="" className="mx-auto size-12" />
          <h5 className="mb-1 mt-5 text-lg font-semibold text-default-800">
            {title}
          </h5>
          <p className="text-sm font-normal text-default-500">
            {description}
          </p>
          <div className="mt-5 flex justify-center gap-2">
            <button
              type="button"
              className="btn text-danger bg-transparent hover:bg-danger/10"
              onClick={onClose}
              disabled={isLoading}
            >
              {cancelText}
            </button>
            <button
              type="button"
              className="btn bg-danger text-white"
              onClick={onConfirm}
              disabled={isLoading}
            >
              {isLoading ? 'Deleting...' : confirmText}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DeleteConfirmModal;
