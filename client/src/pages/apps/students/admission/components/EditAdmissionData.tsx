import { SearchableSelect } from '@/components/SearchableSelect';
import img from '@/assets/images/user/user-dummy-img.jpg';
import { LuImagePlus, LuX } from 'react-icons/lu';

const EditAdmissionData = () => (
  <div
    id="admissionEdit"
    className="hs-overlay hidden size-full fixed top-0 start-0 z-80 overflow-x-hidden overflow-y-auto pointer-events-none"
    role="dialog"
    tabIndex={-1}
    aria-labelledby="admissionEditLabel"
  >
    <div className="hs-overlay-animation-target hs-overlay-open:scale-100 hs-overlay-open:opacity-100 scale-95 opacity-0 ease-in-out transition-all duration-200 max-w-md lg:w-full m-3 mx-auto min-h-[calc(100%-56px)] flex items-center">
      <div className="w-full flex flex-col card border border-default-200 shadow-2xs rounded-xl pointer-events-auto">
        <div className="card-header">
          <h3 id="admissionEditLabel" className="font-semibold text-base text-default-800">
            Edit Student Data
          </h3>
          <button type="button" aria-label="Close" data-hs-overlay="#admissionEdit">
            <span className="sr-only">Close</span>
            <LuX className="size-5" />
          </button>
        </div>

        <div className="card-body overflow-y-auto lg:h-full h-160">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-12 flex justify-center">
              <div className="relative mx-auto mb-4 rounded-full shadow-md size-24 bg-default-200">
                <img
                  src={img}
                  alt="Student profile"
                  className="object-cover w-full h-full rounded-full user-profile-image"
                />
                <div className="absolute bottom-0 right-0 flex items-center justify-center rounded-full size-8 bg-default-50 shadow-lg cursor-pointer">
                  <input id="studentProfileImage" name="studentProfileImage" type="file" className="hidden" />
                  <label
                    htmlFor="studentProfileImage"
                    className="flex items-center justify-center w-full h-full rounded-full cursor-pointer"
                  >
                    <LuImagePlus className="size-4 text-default-400" />
                  </label>
                </div>
              </div>
            </div>

            <div className="lg:col-span-12">
              <label htmlFor="studentId" className="block mb-2 text-sm font-medium text-default-700">
                Student ID
              </label>
              <input type="text" id="studentId" defaultValue="#STU1001528" className="form-input" disabled />
            </div>

            <div className="lg:col-span-12">
              <label htmlFor="studentName" className="block mb-2 text-sm font-medium text-default-700">
                Name
              </label>
              <input type="text" id="studentName" placeholder="Student name" className="form-input" />
            </div>

            <div className="lg:col-span-12">
              <label htmlFor="studentEmail" className="block mb-2 text-sm font-medium text-default-700">
                Email
              </label>
              <input type="email" id="studentEmail" placeholder="student@example.com" className="form-input" />
            </div>

            <div className="lg:col-span-6">
              <label htmlFor="studentPhone" className="block mb-2 text-sm font-medium text-default-700">
                Phone Number
              </label>
              <input type="text" id="studentPhone" placeholder="Enter phone number" className="form-input" />
            </div>

            <div className="lg:col-span-6">
              <label htmlFor="studentLocation" className="block mb-2 text-sm font-medium text-default-700">
                Location
              </label>
              <input type="text" id="studentLocation" placeholder="Enter location" className="form-input" />
            </div>

            <div className="lg:col-span-6">
              <label htmlFor="admissionDate" className="block mb-2 text-sm font-medium text-default-700">
                Admission Date
              </label>
              <input type="date" id="admissionDate" className="form-input" />
            </div>

            <div className="lg:col-span-6">
              <label htmlFor="studentGrade" className="block mb-2 text-sm font-medium text-default-700">
                Grade
              </label>
              <SearchableSelect id="studentGrade" className="form-input">
                <option>Grade 6</option>
                <option>Grade 7</option>
                <option>Grade 8</option>
                <option>Grade 9</option>
                <option>Grade 10</option>
                <option>Grade 11</option>
                <option>Grade 12</option>
              </SearchableSelect>
            </div>
          </div>
        </div>

        <div className="card-footer flex justify-end gap-2">
          <button
            type="button"
            className="btn bg-transparent border-0 text-danger hover:bg-danger/10"
            data-hs-overlay="#admissionEdit"
          >
            Cancel
          </button>
          <button type="button" className="btn bg-primary text-white">
            Update
          </button>
        </div>
      </div>
    </div>
  </div>
);

export default EditAdmissionData;
