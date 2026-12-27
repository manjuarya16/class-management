ALTER TABLE public.institutes
    DROP CONSTRAINT IF EXISTS institutes_institute_type_check;

ALTER TABLE public.institutes
    ADD CONSTRAINT institutes_institute_type_check
    CHECK (institute_type IN (
        'ngo',
        'coaching',
        'tuition',
        'school',
        'college',
        'university',
        'training',
        'hobby',
        'skill',
        'other'
    ));
