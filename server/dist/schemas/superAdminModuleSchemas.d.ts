import { z } from 'zod';
declare const schemas: {
    readonly pricing: z.ZodObject<{
        code: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
        name: z.ZodString;
        description: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
        amount: z.ZodPreprocess<z.ZodCoercedNumber<unknown>, unknown>;
        currency: z.ZodDefault<z.ZodEnum<{
            INR: "INR";
            USD: "USD";
            EUR: "EUR";
            GBP: "GBP";
        }>>;
        billing_interval: z.ZodEnum<{
            monthly: "monthly";
            quarterly: "quarterly";
            yearly: "yearly";
            one_time: "one_time";
        }>;
        trial_days: z.ZodPreprocess<z.ZodDefault<z.ZodCoercedNumber<unknown>>, unknown>;
        features: z.ZodDefault<z.ZodArray<z.ZodString>>;
        is_active: z.ZodDefault<z.ZodBoolean>;
        sort_order: z.ZodDefault<z.ZodNumber>;
    }, z.core.$strip>;
    readonly subscriptions: z.ZodObject<{
        institution_id: z.ZodString;
        pricing_tier_id: z.ZodString;
        status: z.ZodDefault<z.ZodEnum<{
            active: "active";
            trial: "trial";
            past_due: "past_due";
            cancelled: "cancelled";
            expired: "expired";
        }>>;
        starts_at: z.ZodPreprocess<z.ZodOptional<z.ZodISODate>, unknown>;
        ends_at: z.ZodPreprocess<z.ZodOptional<z.ZodISODate>, unknown>;
        trial_ends_at: z.ZodPreprocess<z.ZodOptional<z.ZodISODate>, unknown>;
        notes: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
    }, z.core.$strip>;
    readonly payments: z.ZodObject<{
        institution_id: z.ZodString;
        subscription_id: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
        invoice_number: z.ZodString;
        amount: z.ZodPreprocess<z.ZodCoercedNumber<unknown>, unknown>;
        currency: z.ZodDefault<z.ZodEnum<{
            INR: "INR";
            USD: "USD";
            EUR: "EUR";
            GBP: "GBP";
        }>>;
        status: z.ZodDefault<z.ZodEnum<{
            void: "void";
            pending: "pending";
            paid: "paid";
            failed: "failed";
            refunded: "refunded";
        }>>;
        payment_method: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
        reference_number: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
        due_date: z.ZodPreprocess<z.ZodOptional<z.ZodISODate>, unknown>;
        paid_at: z.ZodPreprocess<z.ZodOptional<z.ZodISODate>, unknown>;
        notes: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
    }, z.core.$strip>;
    readonly users: z.ZodObject<{
        name: z.ZodString;
        email: z.ZodString;
        phone: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
        role_id: z.ZodString;
        password: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
        is_active: z.ZodDefault<z.ZodBoolean>;
    }, z.core.$strip>;
    readonly roles: z.ZodObject<{
        name: z.ZodString;
        description: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
        parent_role_id: z.ZodPreprocess<z.ZodNullable<z.ZodString>, unknown>;
        permissions: z.ZodDefault<z.ZodArray<z.ZodEnum<{
            "platform.dashboard.view": "platform.dashboard.view";
            "platform.organizations.view": "platform.organizations.view";
            "platform.organizations.create": "platform.organizations.create";
            "platform.organizations.edit": "platform.organizations.edit";
            "platform.organizations.delete": "platform.organizations.delete";
            "platform.domains.view": "platform.domains.view";
            "platform.subscriptions.view": "platform.subscriptions.view";
            "platform.subscriptions.create": "platform.subscriptions.create";
            "platform.subscriptions.edit": "platform.subscriptions.edit";
            "platform.subscriptions.delete": "platform.subscriptions.delete";
            "platform.payments.view": "platform.payments.view";
            "platform.payments.create": "platform.payments.create";
            "platform.payments.edit": "platform.payments.edit";
            "platform.payments.delete": "platform.payments.delete";
            "platform.users.view": "platform.users.view";
            "platform.users.create": "platform.users.create";
            "platform.users.edit": "platform.users.edit";
            "platform.users.delete": "platform.users.delete";
            "platform.roles.view": "platform.roles.view";
            "platform.roles.create": "platform.roles.create";
            "platform.roles.edit": "platform.roles.edit";
            "platform.roles.delete": "platform.roles.delete";
            "platform.access_management.view": "platform.access_management.view";
            "platform.access_management.edit": "platform.access_management.edit";
            "platform.demos.view": "platform.demos.view";
            "platform.demos.create": "platform.demos.create";
            "platform.demos.edit": "platform.demos.edit";
            "platform.demos.delete": "platform.demos.delete";
            "platform.pricing.view": "platform.pricing.view";
            "platform.pricing.create": "platform.pricing.create";
            "platform.pricing.edit": "platform.pricing.edit";
            "platform.pricing.delete": "platform.pricing.delete";
            "platform.email_templates.view": "platform.email_templates.view";
            "platform.email_templates.create": "platform.email_templates.create";
            "platform.email_templates.edit": "platform.email_templates.edit";
            "platform.email_templates.delete": "platform.email_templates.delete";
            "platform.smtp.view": "platform.smtp.view";
            "platform.smtp.edit": "platform.smtp.edit";
            "platform.notifications.view": "platform.notifications.view";
            "platform.notifications.create": "platform.notifications.create";
            "platform.notifications.edit": "platform.notifications.edit";
            "platform.notifications.delete": "platform.notifications.delete";
            "platform.profile.view": "platform.profile.view";
            "platform.profile.edit": "platform.profile.edit";
        }>>>;
    }, z.core.$strip>;
    readonly 'access-management': z.ZodObject<{
        permissions: z.ZodArray<z.ZodEnum<{
            "platform.dashboard.view": "platform.dashboard.view";
            "platform.organizations.view": "platform.organizations.view";
            "platform.organizations.create": "platform.organizations.create";
            "platform.organizations.edit": "platform.organizations.edit";
            "platform.organizations.delete": "platform.organizations.delete";
            "platform.domains.view": "platform.domains.view";
            "platform.subscriptions.view": "platform.subscriptions.view";
            "platform.subscriptions.create": "platform.subscriptions.create";
            "platform.subscriptions.edit": "platform.subscriptions.edit";
            "platform.subscriptions.delete": "platform.subscriptions.delete";
            "platform.payments.view": "platform.payments.view";
            "platform.payments.create": "platform.payments.create";
            "platform.payments.edit": "platform.payments.edit";
            "platform.payments.delete": "platform.payments.delete";
            "platform.users.view": "platform.users.view";
            "platform.users.create": "platform.users.create";
            "platform.users.edit": "platform.users.edit";
            "platform.users.delete": "platform.users.delete";
            "platform.roles.view": "platform.roles.view";
            "platform.roles.create": "platform.roles.create";
            "platform.roles.edit": "platform.roles.edit";
            "platform.roles.delete": "platform.roles.delete";
            "platform.access_management.view": "platform.access_management.view";
            "platform.access_management.edit": "platform.access_management.edit";
            "platform.demos.view": "platform.demos.view";
            "platform.demos.create": "platform.demos.create";
            "platform.demos.edit": "platform.demos.edit";
            "platform.demos.delete": "platform.demos.delete";
            "platform.pricing.view": "platform.pricing.view";
            "platform.pricing.create": "platform.pricing.create";
            "platform.pricing.edit": "platform.pricing.edit";
            "platform.pricing.delete": "platform.pricing.delete";
            "platform.email_templates.view": "platform.email_templates.view";
            "platform.email_templates.create": "platform.email_templates.create";
            "platform.email_templates.edit": "platform.email_templates.edit";
            "platform.email_templates.delete": "platform.email_templates.delete";
            "platform.smtp.view": "platform.smtp.view";
            "platform.smtp.edit": "platform.smtp.edit";
            "platform.notifications.view": "platform.notifications.view";
            "platform.notifications.create": "platform.notifications.create";
            "platform.notifications.edit": "platform.notifications.edit";
            "platform.notifications.delete": "platform.notifications.delete";
            "platform.profile.view": "platform.profile.view";
            "platform.profile.edit": "platform.profile.edit";
        }>>;
    }, z.core.$strip>;
    readonly demos: z.ZodObject<{
        contact_name: z.ZodString;
        organization_name: z.ZodString;
        email: z.ZodString;
        phone: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
        message: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
        status: z.ZodDefault<z.ZodEnum<{
            closed: "closed";
            new: "new";
            contacted: "contacted";
            scheduled: "scheduled";
            converted: "converted";
        }>>;
        follow_up_at: z.ZodPreprocess<z.ZodOptional<z.ZodISODateTime>, unknown>;
    }, z.core.$strip>;
    readonly 'email-templates': z.ZodObject<{
        code: z.ZodString;
        name: z.ZodString;
        channel: z.ZodDefault<z.ZodEnum<{
            email: "email";
            sms: "sms";
        }>>;
        language: z.ZodDefault<z.ZodString>;
        subject: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
        body: z.ZodString;
        is_active: z.ZodDefault<z.ZodBoolean>;
    }, z.core.$strip>;
    readonly smtp: z.ZodObject<{
        host: z.ZodString;
        port: z.ZodPreprocess<z.ZodCoercedNumber<unknown>, unknown>;
        username: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
        password: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
        from_name: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
        from_email: z.ZodString;
        secure: z.ZodDefault<z.ZodBoolean>;
    }, z.core.$strip>;
    readonly notifications: z.ZodObject<{
        title: z.ZodString;
        message: z.ZodString;
        type: z.ZodDefault<z.ZodEnum<{
            info: "info";
            success: "success";
            warning: "warning";
            critical: "critical";
        }>>;
        is_read: z.ZodDefault<z.ZodBoolean>;
    }, z.core.$strip>;
};
export declare const activateDemoRequestSchema: z.ZodObject<{
    activation_type: z.ZodEnum<{
        active: "active";
        trial: "trial";
    }>;
    trial_days: z.ZodPreprocess<z.ZodOptional<z.ZodCoercedNumber<unknown>>, unknown>;
    pricing_tier_id: z.ZodString;
}, z.core.$strip>;
export declare const updateTrialDaysSchema: z.ZodObject<{
    trial_days: z.ZodCoercedNumber<unknown>;
}, z.core.$strip>;
export declare const demoFollowUpSchema: z.ZodObject<{
    note: z.ZodString;
}, z.core.$strip>;
export declare const demoRescheduleSchema: z.ZodObject<{
    demo_scheduled_at: z.ZodISODateTime;
}, z.core.$strip>;
export declare const razorpayPaymentVerificationSchema: z.ZodObject<{
    razorpay_order_id: z.ZodString;
    razorpay_payment_id: z.ZodString;
    razorpay_signature: z.ZodString;
}, z.core.$strip>;
export declare const sendPlatformPaymentLinkSchema: z.ZodObject<{
    invoice_id: z.ZodString;
}, z.core.$strip>;
export type ActivateDemoRequest = z.infer<typeof activateDemoRequestSchema>;
export type UpdateTrialDaysRequest = z.infer<typeof updateTrialDaysSchema>;
export type PlatformModuleKey = keyof typeof schemas | 'domains';
export declare const isPlatformModuleKey: (value: string) => value is PlatformModuleKey;
export declare const getPlatformModuleSchema: (module: Exclude<PlatformModuleKey, "domains">) => z.ZodObject<{
    code: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
    name: z.ZodString;
    description: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
    amount: z.ZodPreprocess<z.ZodCoercedNumber<unknown>, unknown>;
    currency: z.ZodDefault<z.ZodEnum<{
        INR: "INR";
        USD: "USD";
        EUR: "EUR";
        GBP: "GBP";
    }>>;
    billing_interval: z.ZodEnum<{
        monthly: "monthly";
        quarterly: "quarterly";
        yearly: "yearly";
        one_time: "one_time";
    }>;
    trial_days: z.ZodPreprocess<z.ZodDefault<z.ZodCoercedNumber<unknown>>, unknown>;
    features: z.ZodDefault<z.ZodArray<z.ZodString>>;
    is_active: z.ZodDefault<z.ZodBoolean>;
    sort_order: z.ZodDefault<z.ZodNumber>;
}, z.core.$strip> | z.ZodObject<{
    institution_id: z.ZodString;
    pricing_tier_id: z.ZodString;
    status: z.ZodDefault<z.ZodEnum<{
        active: "active";
        trial: "trial";
        past_due: "past_due";
        cancelled: "cancelled";
        expired: "expired";
    }>>;
    starts_at: z.ZodPreprocess<z.ZodOptional<z.ZodISODate>, unknown>;
    ends_at: z.ZodPreprocess<z.ZodOptional<z.ZodISODate>, unknown>;
    trial_ends_at: z.ZodPreprocess<z.ZodOptional<z.ZodISODate>, unknown>;
    notes: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
}, z.core.$strip> | z.ZodObject<{
    institution_id: z.ZodString;
    subscription_id: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
    invoice_number: z.ZodString;
    amount: z.ZodPreprocess<z.ZodCoercedNumber<unknown>, unknown>;
    currency: z.ZodDefault<z.ZodEnum<{
        INR: "INR";
        USD: "USD";
        EUR: "EUR";
        GBP: "GBP";
    }>>;
    status: z.ZodDefault<z.ZodEnum<{
        void: "void";
        pending: "pending";
        paid: "paid";
        failed: "failed";
        refunded: "refunded";
    }>>;
    payment_method: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
    reference_number: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
    due_date: z.ZodPreprocess<z.ZodOptional<z.ZodISODate>, unknown>;
    paid_at: z.ZodPreprocess<z.ZodOptional<z.ZodISODate>, unknown>;
    notes: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
}, z.core.$strip> | z.ZodObject<{
    name: z.ZodString;
    email: z.ZodString;
    phone: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
    role_id: z.ZodString;
    password: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
    is_active: z.ZodDefault<z.ZodBoolean>;
}, z.core.$strip> | z.ZodObject<{
    name: z.ZodString;
    description: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
    parent_role_id: z.ZodPreprocess<z.ZodNullable<z.ZodString>, unknown>;
    permissions: z.ZodDefault<z.ZodArray<z.ZodEnum<{
        "platform.dashboard.view": "platform.dashboard.view";
        "platform.organizations.view": "platform.organizations.view";
        "platform.organizations.create": "platform.organizations.create";
        "platform.organizations.edit": "platform.organizations.edit";
        "platform.organizations.delete": "platform.organizations.delete";
        "platform.domains.view": "platform.domains.view";
        "platform.subscriptions.view": "platform.subscriptions.view";
        "platform.subscriptions.create": "platform.subscriptions.create";
        "platform.subscriptions.edit": "platform.subscriptions.edit";
        "platform.subscriptions.delete": "platform.subscriptions.delete";
        "platform.payments.view": "platform.payments.view";
        "platform.payments.create": "platform.payments.create";
        "platform.payments.edit": "platform.payments.edit";
        "platform.payments.delete": "platform.payments.delete";
        "platform.users.view": "platform.users.view";
        "platform.users.create": "platform.users.create";
        "platform.users.edit": "platform.users.edit";
        "platform.users.delete": "platform.users.delete";
        "platform.roles.view": "platform.roles.view";
        "platform.roles.create": "platform.roles.create";
        "platform.roles.edit": "platform.roles.edit";
        "platform.roles.delete": "platform.roles.delete";
        "platform.access_management.view": "platform.access_management.view";
        "platform.access_management.edit": "platform.access_management.edit";
        "platform.demos.view": "platform.demos.view";
        "platform.demos.create": "platform.demos.create";
        "platform.demos.edit": "platform.demos.edit";
        "platform.demos.delete": "platform.demos.delete";
        "platform.pricing.view": "platform.pricing.view";
        "platform.pricing.create": "platform.pricing.create";
        "platform.pricing.edit": "platform.pricing.edit";
        "platform.pricing.delete": "platform.pricing.delete";
        "platform.email_templates.view": "platform.email_templates.view";
        "platform.email_templates.create": "platform.email_templates.create";
        "platform.email_templates.edit": "platform.email_templates.edit";
        "platform.email_templates.delete": "platform.email_templates.delete";
        "platform.smtp.view": "platform.smtp.view";
        "platform.smtp.edit": "platform.smtp.edit";
        "platform.notifications.view": "platform.notifications.view";
        "platform.notifications.create": "platform.notifications.create";
        "platform.notifications.edit": "platform.notifications.edit";
        "platform.notifications.delete": "platform.notifications.delete";
        "platform.profile.view": "platform.profile.view";
        "platform.profile.edit": "platform.profile.edit";
    }>>>;
}, z.core.$strip> | z.ZodObject<{
    permissions: z.ZodArray<z.ZodEnum<{
        "platform.dashboard.view": "platform.dashboard.view";
        "platform.organizations.view": "platform.organizations.view";
        "platform.organizations.create": "platform.organizations.create";
        "platform.organizations.edit": "platform.organizations.edit";
        "platform.organizations.delete": "platform.organizations.delete";
        "platform.domains.view": "platform.domains.view";
        "platform.subscriptions.view": "platform.subscriptions.view";
        "platform.subscriptions.create": "platform.subscriptions.create";
        "platform.subscriptions.edit": "platform.subscriptions.edit";
        "platform.subscriptions.delete": "platform.subscriptions.delete";
        "platform.payments.view": "platform.payments.view";
        "platform.payments.create": "platform.payments.create";
        "platform.payments.edit": "platform.payments.edit";
        "platform.payments.delete": "platform.payments.delete";
        "platform.users.view": "platform.users.view";
        "platform.users.create": "platform.users.create";
        "platform.users.edit": "platform.users.edit";
        "platform.users.delete": "platform.users.delete";
        "platform.roles.view": "platform.roles.view";
        "platform.roles.create": "platform.roles.create";
        "platform.roles.edit": "platform.roles.edit";
        "platform.roles.delete": "platform.roles.delete";
        "platform.access_management.view": "platform.access_management.view";
        "platform.access_management.edit": "platform.access_management.edit";
        "platform.demos.view": "platform.demos.view";
        "platform.demos.create": "platform.demos.create";
        "platform.demos.edit": "platform.demos.edit";
        "platform.demos.delete": "platform.demos.delete";
        "platform.pricing.view": "platform.pricing.view";
        "platform.pricing.create": "platform.pricing.create";
        "platform.pricing.edit": "platform.pricing.edit";
        "platform.pricing.delete": "platform.pricing.delete";
        "platform.email_templates.view": "platform.email_templates.view";
        "platform.email_templates.create": "platform.email_templates.create";
        "platform.email_templates.edit": "platform.email_templates.edit";
        "platform.email_templates.delete": "platform.email_templates.delete";
        "platform.smtp.view": "platform.smtp.view";
        "platform.smtp.edit": "platform.smtp.edit";
        "platform.notifications.view": "platform.notifications.view";
        "platform.notifications.create": "platform.notifications.create";
        "platform.notifications.edit": "platform.notifications.edit";
        "platform.notifications.delete": "platform.notifications.delete";
        "platform.profile.view": "platform.profile.view";
        "platform.profile.edit": "platform.profile.edit";
    }>>;
}, z.core.$strip> | z.ZodObject<{
    contact_name: z.ZodString;
    organization_name: z.ZodString;
    email: z.ZodString;
    phone: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
    message: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
    status: z.ZodDefault<z.ZodEnum<{
        closed: "closed";
        new: "new";
        contacted: "contacted";
        scheduled: "scheduled";
        converted: "converted";
    }>>;
    follow_up_at: z.ZodPreprocess<z.ZodOptional<z.ZodISODateTime>, unknown>;
}, z.core.$strip> | z.ZodObject<{
    code: z.ZodString;
    name: z.ZodString;
    channel: z.ZodDefault<z.ZodEnum<{
        email: "email";
        sms: "sms";
    }>>;
    language: z.ZodDefault<z.ZodString>;
    subject: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
    body: z.ZodString;
    is_active: z.ZodDefault<z.ZodBoolean>;
}, z.core.$strip> | z.ZodObject<{
    host: z.ZodString;
    port: z.ZodPreprocess<z.ZodCoercedNumber<unknown>, unknown>;
    username: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
    password: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
    from_name: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
    from_email: z.ZodString;
    secure: z.ZodDefault<z.ZodBoolean>;
}, z.core.$strip> | z.ZodObject<{
    title: z.ZodString;
    message: z.ZodString;
    type: z.ZodDefault<z.ZodEnum<{
        info: "info";
        success: "success";
        warning: "warning";
        critical: "critical";
    }>>;
    is_read: z.ZodDefault<z.ZodBoolean>;
}, z.core.$strip>;
export declare const profileSchema: z.ZodObject<{
    name: z.ZodString;
    phone: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
}, z.core.$strip>;
export declare const changePasswordSchema: z.ZodObject<{
    current_password: z.ZodString;
    new_password: z.ZodString;
}, z.core.$strip>;
export {};
//# sourceMappingURL=superAdminModuleSchemas.d.ts.map