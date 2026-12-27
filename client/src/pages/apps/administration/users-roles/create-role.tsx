import { Fragment, useState, useEffect, useMemo, type ReactNode, type FormEvent } from 'react';
import { FormStepFooter, FormStepSection as FormSection, FormStepTabs } from '@/components/FormStepWizard';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import SearchableSelect from '@/components/SearchableSelect';
import { usePermissions, type ModulePermissionEntry, type TenantPermissionMatrix } from '@/utils/permissions';
import { menuItemsData } from '@/layouts/SideNav/menu';
import {
  aggregatePermissionsForSave,
  buildMenuPermissionTree,
  collectLeafNodes,
  hydrateMenuPermissions,
  type PermissionTreeNode,
} from '@/utils/menuPermissions';
import {
  LuArrowLeft,
  LuCheck,
  LuChevronDown,
  LuChevronRight,
  LuFileText,
  LuSave,
  LuSearch,
  LuShieldCheck,
} from 'react-icons/lu';
import type { IconType } from 'react-icons';
import PageMeta from '@/components/PageMeta';
import { showSuccess, showError, showWarning } from '@/utils/swal';
import { getRoles, createRole, updateRole, buildRoleHierarchy } from '@/store/userRoleStore';
import type { RoleItem } from '@/interfaces/userRoleInterface';

type FormSectionDefinition = {
  id: string;
  title: string;
  icon: IconType;
};

const formSections: FormSectionDefinition[] = [
  { id: 'role-details', title: '1. Role Identity & Details', icon: LuShieldCheck },
  { id: 'role-permissions', title: '2. Module-Wise Permissions Matrix', icon: LuFileText },
];

const MENU_PERMISSION_TREE: PermissionTreeNode[] = buildMenuPermissionTree(menuItemsData);
const ALL_MENU_LEAVES = collectLeafNodes(MENU_PERMISSION_TREE);

const DEFAULT_COLLAPSED_MENUS: Record<string, boolean> = (() => {
  const collapsed: Record<string, boolean> = {};
  const firstTopId = MENU_PERMISSION_TREE[0]?.id;
  const walk = (nodes: PermissionTreeNode[]) => {
    for (const node of nodes) {
      if (node.children && node.children.length > 0) {
        if (node.id !== firstTopId && node.id !== 'Administration') {
          collapsed[node.id] = true;
        }
        walk(node.children);
      }
    }
  };
  walk(MENU_PERMISSION_TREE);
  return collapsed;
})();

const SHARED_BACKEND_PEER_MAP = (() => {
  const byBackend = new Map<string, PermissionTreeNode[]>();
  for (const leaf of ALL_MENU_LEAVES) {
    if (!leaf.backendModule) continue;
    const list = byBackend.get(leaf.backendModule) || [];
    list.push(leaf);
    byBackend.set(leaf.backendModule, list);
  }
  const peers = new Map<string, string[]>();
  for (const [, group] of byBackend) {
    if (group.length <= 1) continue;
    for (const leaf of group) {
      if (!leaf.permKey) continue;
      peers.set(
        leaf.permKey,
        group.filter(other => other.permKey !== leaf.permKey).map(other => other.label),
      );
    }
  }
  return peers;
})();

const EMPTY_PERM: ModulePermissionEntry = {
  can_view: false,
  can_add: false,
  can_edit: false,
  can_delete: false,
};
const LEAVE_APPROVAL_PERMISSION_KEY = 'hr.leave_approval';

const PERM_ACTIONS: Array<keyof ModulePermissionEntry> = [
  'can_view',
  'can_add',
  'can_edit',
  'can_delete',
];

const ACTION_LABELS: Record<keyof ModulePermissionEntry, string> = {
  can_view: 'View',
  can_add: 'Create',
  can_edit: 'Edit',
  can_delete: 'Delete',
};

const LEAF_BY_PERM_KEY = new Map<string, PermissionTreeNode>(
  ALL_MENU_LEAVES.filter((leaf): leaf is PermissionTreeNode & { permKey: string } => Boolean(leaf.permKey)).map(
    leaf => [leaf.permKey, leaf],
  ),
);

const BASE_MODULE_DEPENDENTS = (() => {
  const dependents = new Map<string, PermissionTreeNode[]>();
  for (const leaf of ALL_MENU_LEAVES) {
    if (!leaf.permKey || !leaf.backendModule) continue;
    if (leaf.permKey === leaf.backendModule) continue;
    if (!LEAF_BY_PERM_KEY.has(leaf.backendModule)) continue;
    const list = dependents.get(leaf.backendModule) || [];
    list.push(leaf);
    dependents.set(leaf.backendModule, list);
  }
  return dependents;
})();

const getBlockingDependents = (
  matrix: TenantPermissionMatrix,
  modKey: string,
  action: keyof ModulePermissionEntry,
  excludingKeys?: Set<string>,
): PermissionTreeNode[] => {
  const dependents = BASE_MODULE_DEPENDENTS.get(modKey);
  if (!dependents || dependents.length === 0) return [];
  return dependents.filter(
    dep =>
      Boolean(dep.permKey) &&
      !excludingKeys?.has(dep.permKey!) &&
      Boolean(matrix[dep.permKey!]?.[action]),
  );
};

const getRolePermissionMatrix = (role: RoleItem): TenantPermissionMatrix => {
  const savedMatrix: TenantPermissionMatrix = {};
  (role.permissions || []).forEach(permission => {
    savedMatrix[permission.module] = {
      can_view: Boolean(permission.can_view),
      can_add: Boolean(permission.can_add),
      can_edit: Boolean(permission.can_edit),
      can_delete: Boolean(permission.can_delete),
    };
  });
  return hydrateMenuPermissions(savedMatrix, MENU_PERMISSION_TREE);
};

const inputClass =
  'mt-1 block w-full rounded-md border border-default-200 bg-white px-3 py-2 text-sm text-default-800 shadow-sm outline-none focus:border-primary focus:ring-0';

const RoleCreatePage = ({ permissionsOnly = false }: { permissionsOnly?: boolean }) => {
  const navigate = useNavigate();
  const { roleId } = useParams<{ roleId?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialRoleId = searchParams.get('roleId') || '';
  const initialParentRoleId = searchParams.get('parent_role_id') || '';
  const returnTo = permissionsOnly || searchParams.get('returnTo') === 'permissions'
    ? '/administration/permissions'
    : '/administration/roles';
  const [selectedRoleId, setSelectedRoleId] = useState(initialRoleId);
  const editingRoleId = permissionsOnly ? selectedRoleId : roleId;
  const isEditing = Boolean(editingRoleId);
  const { isFullAdmin, can, user } = usePermissions();
  const userPermissions = user?.permissions as Record<string, unknown> | undefined;
  const hasSpecificPermissionAccess = Boolean(
    userPermissions && Object.prototype.hasOwnProperty.call(userPermissions, 'administration.permissions'),
  );
  const canEditAccess = isFullAdmin || (
    hasSpecificPermissionAccess
      ? can('administration.permissions', 'can_edit')
      : can('users_roles', 'can_edit')
  );

  const [activeSection, setActiveSection] = useState(
    searchParams.get('section') === 'role-permissions' ? formSections[1].id : formSections[0].id,
  );
  const [allRoles, setAllRoles] = useState<RoleItem[]>([]);
  const [existingRole, setExistingRole] = useState<RoleItem | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [moduleSearch, setModuleSearch] = useState('');
  const [showNoticeDetails, setShowNoticeDetails] = useState(false);

  // Form Fields
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [parentRoleId, setParentRoleId] = useState(initialParentRoleId);
  const [permissions, setPermissions] = useState<TenantPermissionMatrix>({});
  const [collapsedMenus, setCollapsedMenus] = useState<Record<string, boolean>>(() => DEFAULT_COLLAPSED_MENUS);

  useEffect(() => {
    const init = async () => {
      const initialPerms: TenantPermissionMatrix = {};
      ALL_MENU_LEAVES.forEach(leaf => {
        if (leaf.permKey) {
          initialPerms[leaf.permKey] = { can_view: true, can_add: false, can_edit: false, can_delete: false };
        }
      });
      initialPerms[LEAVE_APPROVAL_PERMISSION_KEY] = { ...EMPTY_PERM };

      setIsLoading(true);
      try {
        const list = await getRoles();
        setAllRoles(list);

        if (roleId) {
          const found = list.find(r => r.id === roleId);
          if (found) {
            setExistingRole(found);
            setName(found.name);
            setDescription(found.description || '');
            setParentRoleId(found.parent_role_id || '');
            setPermissions(getRolePermissionMatrix(found));
          } else {
            showError('Role Not Found', 'Could not locate role.');
            navigate(returnTo);
          }
        } else if (!permissionsOnly) {
          setPermissions(initialPerms);
          if (!initialParentRoleId && !isFullAdmin) {
            const ownRole = list.find(r => r.is_own_role) || list[0];
            if (ownRole) setParentRoleId(ownRole.id);
          }
        }
      } catch (err: unknown) {
        showError('Load Error', err instanceof Error ? err.message : 'Error fetching role');
      } finally {
        setIsLoading(false);
      }
    };
    init();
  }, [roleId, navigate, initialParentRoleId, isFullAdmin, permissionsOnly, returnTo]);

  useEffect(() => {
    if (!permissionsOnly || !selectedRoleId || allRoles.length === 0) return;
    const selectedRole = allRoles.find(role => role.id === selectedRoleId);
    if (!selectedRole || selectedRole.can_manage === false) {
      setExistingRole(null);
      setPermissions({});
      showError('Role Unavailable', 'You do not have access to manage this role.');
      return;
    }
    setExistingRole(selectedRole);
    setName(selectedRole.name);
    setDescription(selectedRole.description || '');
    setParentRoleId(selectedRole.parent_role_id || '');
    setPermissions(getRolePermissionMatrix(selectedRole));
  }, [permissionsOnly, selectedRoleId, allRoles]);

  useEffect(() => {
    if (searchParams.get('section') !== 'role-permissions' || isLoading || !existingRole) return;
    const section = formSections[1];
    setActiveSection(section.id);
    document.getElementById(section.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [searchParams, isLoading, existingRole]);

  const availableParentRoles = useMemo(() => {
    if (!isEditing || !roleId) return buildRoleHierarchy(allRoles).flat;
    const excluded = new Set<string>([roleId]);
    let added = true;
    while (added) {
      added = false;
      for (const r of allRoles) {
        if (r.parent_role_id && excluded.has(r.parent_role_id) && !excluded.has(r.id)) {
          excluded.add(r.id);
          added = true;
        }
      }
    }
    return buildRoleHierarchy(allRoles.filter(r => !excluded.has(r.id))).flat;
  }, [allRoles, isEditing, roleId]);
  const manageableRoles = allRoles.filter(role => role.can_manage !== false);

  const goToSection = (section: FormSectionDefinition) => {
    setActiveSection(section.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const toggleModuleAction = (
    modKey: string,
    action: keyof ModulePermissionEntry,
    checked: boolean,
  ) => {
    if (!checked) {
      const blockers = getBlockingDependents(permissions, modKey, action);
      if (blockers.length > 0) {
        const baseLabel = LEAF_BY_PERM_KEY.get(modKey)?.label || modKey;
        showWarning(
          'Dependent Permission Required',
          `You cannot uncheck ${ACTION_LABELS[action]} for "${baseLabel}" because it is dependent on: ${blockers.map(b => b.label).join(', ')}. Please uncheck those modules first.`,
        );
        return;
      }
    }

    setPermissions(prev => {
      const current = prev[modKey] || EMPTY_PERM;
      const next: TenantPermissionMatrix = {
        ...prev,
        [modKey]: { ...current, [action]: checked },
      };
      if (checked) {
        const leaf = LEAF_BY_PERM_KEY.get(modKey);
        if (leaf?.backendModule && leaf.backendModule !== modKey && LEAF_BY_PERM_KEY.has(leaf.backendModule)) {
          const baseCurrent = next[leaf.backendModule] || EMPTY_PERM;
          next[leaf.backendModule] = { ...baseCurrent, [action]: true };
        }
      }
      return next;
    });
  };

  const toggleAllForModule = (modKey: string, checked: boolean) => {
    if (!checked) {
      const blockedActions: string[] = [];
      const blockedByLabels = new Set<string>();
      const preserved: Partial<ModulePermissionEntry> = {};

      for (const action of PERM_ACTIONS) {
        const blockers = getBlockingDependents(permissions, modKey, action);
        if (blockers.length > 0) {
          blockedActions.push(ACTION_LABELS[action]);
          blockers.forEach(b => blockedByLabels.add(b.label));
          preserved[action] = true;
        }
      }

      if (blockedActions.length > 0) {
        const baseLabel = LEAF_BY_PERM_KEY.get(modKey)?.label || modKey;
        showWarning(
          'Dependent Permission Required',
          `Cannot uncheck ${blockedActions.join(', ')} for "${baseLabel}" because it is dependent on: ${Array.from(blockedByLabels).join(', ')}. Please uncheck those modules first.`,
        );
      }

      setPermissions(prev => {
        const next: TenantPermissionMatrix = {
          ...prev,
          [modKey]: {
            can_view: Boolean(preserved.can_view),
            can_add: Boolean(preserved.can_add),
            can_edit: Boolean(preserved.can_edit),
            can_delete: Boolean(preserved.can_delete),
          },
        };
        if (modKey === 'hr.leave_management') {
          next[LEAVE_APPROVAL_PERMISSION_KEY] = {
            ...(prev[LEAVE_APPROVAL_PERMISSION_KEY] || EMPTY_PERM),
            can_view: false,
          };
        }
        return next;
      });
      return;
    }

    setPermissions(prev => {
      const next: TenantPermissionMatrix = {
        ...prev,
        [modKey]: {
          can_view: true,
          can_add: true,
          can_edit: true,
          can_delete: true,
        },
      };
      const leaf = LEAF_BY_PERM_KEY.get(modKey);
      if (leaf?.backendModule && leaf.backendModule !== modKey && LEAF_BY_PERM_KEY.has(leaf.backendModule)) {
        next[leaf.backendModule] = {
          can_view: true,
          can_add: true,
          can_edit: true,
          can_delete: true,
        };
      }
      if (modKey === 'hr.leave_management') {
        next[LEAVE_APPROVAL_PERMISSION_KEY] = {
          ...(prev[LEAVE_APPROVAL_PERMISSION_KEY] || EMPTY_PERM),
          can_view: true,
        };
      }
      return next;
    });
  };

  const toggleLeaveApproval = (checked: boolean) => {
    setPermissions(prev => ({
      ...prev,
      [LEAVE_APPROVAL_PERMISSION_KEY]: {
        ...(prev[LEAVE_APPROVAL_PERMISSION_KEY] || EMPTY_PERM),
        can_view: checked,
      },
    }));
  };

  const toggleGroupAction = (
    node: PermissionTreeNode,
    action: keyof ModulePermissionEntry,
    checked: boolean,
  ) => {
    const leaves = collectLeafNodes([node]);
    const leafKeys = new Set(leaves.map(l => l.permKey).filter((k): k is string => Boolean(k)));

    if (!checked) {
      const blockedNotices: string[] = [];
      setPermissions(prev => {
        const next = { ...prev };
        for (const leaf of leaves) {
          if (!leaf.permKey) continue;
          const blockers = getBlockingDependents(prev, leaf.permKey, action, leafKeys);
          if (blockers.length > 0) {
            blockedNotices.push(`${leaf.label} (needed by ${blockers.map(b => b.label).join(', ')})`);
            continue;
          }
          const current = next[leaf.permKey] || EMPTY_PERM;
          next[leaf.permKey] = { ...current, [action]: false };
        }
        return next;
      });
      if (blockedNotices.length > 0) {
        showWarning(
          'Dependent Permission Required',
          `Cannot uncheck ${ACTION_LABELS[action]} for: ${blockedNotices.join('; ')}.`,
        );
      }
      return;
    }

    setPermissions(prev => {
      const next = { ...prev };
      for (const leaf of leaves) {
        if (!leaf.permKey) continue;
        const current = next[leaf.permKey] || EMPTY_PERM;
        next[leaf.permKey] = { ...current, [action]: true };
        if (leaf.backendModule && leaf.backendModule !== leaf.permKey && LEAF_BY_PERM_KEY.has(leaf.backendModule)) {
          const baseCurrent = next[leaf.backendModule] || EMPTY_PERM;
          next[leaf.backendModule] = { ...baseCurrent, [action]: true };
        }
      }
      return next;
    });
  };

  const toggleAllForGroup = (node: PermissionTreeNode, checked: boolean) => {
    const leaves = collectLeafNodes([node]);
    const leafKeys = new Set(leaves.map(l => l.permKey).filter((k): k is string => Boolean(k)));

    if (!checked) {
      const blockedNotices: string[] = [];
      setPermissions(prev => {
        const next = { ...prev };
        for (const leaf of leaves) {
          if (!leaf.permKey) continue;
          const blockedByLabels = new Set<string>();
          const preserved: Partial<ModulePermissionEntry> = {};
          for (const action of PERM_ACTIONS) {
            const blockers = getBlockingDependents(prev, leaf.permKey, action, leafKeys);
            if (blockers.length > 0) {
              blockers.forEach(b => blockedByLabels.add(b.label));
              preserved[action] = true;
            }
          }
          if (blockedByLabels.size > 0) {
            blockedNotices.push(`${leaf.label} (needed by ${Array.from(blockedByLabels).join(', ')})`);
          }
          next[leaf.permKey] = {
            can_view: Boolean(preserved.can_view),
            can_add: Boolean(preserved.can_add),
            can_edit: Boolean(preserved.can_edit),
            can_delete: Boolean(preserved.can_delete),
          };
        }
        return next;
      });
      if (blockedNotices.length > 0) {
        showWarning(
          'Dependent Permission Required',
          `Some permissions could not be unchecked: ${blockedNotices.join('; ')}.`,
        );
      }
      return;
    }

    setPermissions(prev => {
      const next = { ...prev };
      for (const leaf of leaves) {
        if (!leaf.permKey) continue;
        next[leaf.permKey] = {
          can_view: true,
          can_add: true,
          can_edit: true,
          can_delete: true,
        };
        if (leaf.backendModule && leaf.backendModule !== leaf.permKey && LEAF_BY_PERM_KEY.has(leaf.backendModule)) {
          next[leaf.backendModule] = {
            can_view: true,
            can_add: true,
            can_edit: true,
            can_delete: true,
          };
        }
      }
      return next;
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (permissionsOnly && (!editingRoleId || !existingRole)) {
      showWarning('Select a Role', 'Choose a role before changing its permissions.');
      return;
    }
    if (!name.trim()) {
      showWarning('Role Name Required', 'Please enter a name for this role.');
      return;
    }
    if (name.trim().length < 2 || name.trim().length > 100 || description.trim().length > 1000) {
      showWarning('Invalid Role Details', 'Role names must be 2–100 characters and descriptions no more than 1,000 characters.');
      return;
    }

    const payloadPermissions = {
      ...aggregatePermissionsForSave(permissions, MENU_PERMISSION_TREE),
      [LEAVE_APPROVAL_PERMISSION_KEY]: permissions[LEAVE_APPROVAL_PERMISSION_KEY] || { ...EMPTY_PERM },
    };

    setIsSubmitting(true);
    try {
      if (editingRoleId) {
        await updateRole(editingRoleId, {
          name: name.trim(),
          description: description.trim() || undefined,
          parent_role_id: existingRole?.is_system ? null : parentRoleId || null,
          permissions: payloadPermissions,
        });
        showSuccess('Role Updated', `Role "${name}" updated successfully.`);
      } else {
        await createRole({
          name: name.trim(),
          description: description.trim() || undefined,
          parent_role_id: parentRoleId || null,
          permissions: payloadPermissions,
        });
        showSuccess('Role Created', `Custom role "${name}" created successfully.`);
      }

      navigate(permissionsOnly && editingRoleId ? `${returnTo}?roleId=${editingRoleId}` : returnTo);
    } catch (err: any) {
      const serverMsg = err?.response?.data?.message || err?.message || 'Error saving role';
      showError('Submission Failed', serverMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const filterPermissionTree = (nodes: PermissionTreeNode[], query: string): PermissionTreeNode[] => {
    if (!query) return nodes;
    const q = query.toLowerCase();
    const out: PermissionTreeNode[] = [];
    for (const node of nodes) {
      const selfMatches = node.label.toLowerCase().includes(q);
      if (node.children && node.children.length > 0) {
        const matchedChildren = selfMatches ? node.children : filterPermissionTree(node.children, q);
        if (selfMatches || matchedChildren.length > 0) {
          out.push({ ...node, children: matchedChildren });
        }
      } else if (selfMatches) {
        out.push(node);
      }
    }
    return out;
  };

  const visiblePermissionTree = useMemo(
    () => filterPermissionTree(MENU_PERMISSION_TREE, moduleSearch.trim()),
    [moduleSearch],
  );

  const grantedAreasCount = useMemo(() => {
    return MENU_PERMISSION_TREE.filter(node => {
      const leaves = node.children && node.children.length > 0 ? collectLeafNodes([node]) : [node];
      return leaves.some(l => {
        const k = l.permKey || l.id;
        return Boolean(permissions[k]?.can_view);
      });
    }).length;
  }, [permissions]);

  const getAccessBadgeLabel = (v: boolean, a: boolean, e: boolean, d: boolean) => {
    if (v && a && e && d) return 'Full';
    if (v && !a && !e && !d) return 'View only';
    if (!v && !a && !e && !d) return 'None';
    return 'Custom';
  };

  const renderToggleCell = (checked: boolean, onToggle: () => void, ariaLabel: string) => (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={onToggle}
      className={`inline-flex h-6 w-9 items-center justify-center rounded-md border transition ${
        checked
          ? 'border-primary bg-primary text-white shadow-2xs'
          : 'border-default-200 bg-white hover:border-default-300'
      }`}
    >
      {checked && <LuCheck className="size-3.5 stroke-[2.5]" />}
    </button>
  );

  const renderPermissionRows = (nodes: PermissionTreeNode[], depth = 0): ReactNode =>
    nodes.map(node => {
      if (node.children && node.children.length > 0) {
        const leaves = collectLeafNodes([node]);
        const isCollapsed = moduleSearch.trim() ? false : Boolean(collapsedMenus[node.id]);
        const allView = leaves.length > 0 && leaves.every(l => l.permKey && permissions[l.permKey]?.can_view);
        const allAdd = leaves.length > 0 && leaves.every(l => l.permKey && permissions[l.permKey]?.can_add);
        const allEdit = leaves.length > 0 && leaves.every(l => l.permKey && permissions[l.permKey]?.can_edit);
        const allDelete = leaves.length > 0 && leaves.every(l => l.permKey && permissions[l.permKey]?.can_delete);
        const anyView = leaves.some(l => l.permKey && permissions[l.permKey]?.can_view);
        const anyAdd = leaves.some(l => l.permKey && permissions[l.permKey]?.can_add);
        const anyEdit = leaves.some(l => l.permKey && permissions[l.permKey]?.can_edit);
        const anyDelete = leaves.some(l => l.permKey && permissions[l.permKey]?.can_delete);
        const isFull = allView && allAdd && allEdit && allDelete;
        const accessLabel = isFull
          ? 'Full'
          : anyView && !anyAdd && !anyEdit && !anyDelete && allView
            ? 'View only'
            : !anyView && !anyAdd && !anyEdit && !anyDelete
              ? 'None'
              : 'Custom';

        return (
          <Fragment key={node.id}>
            <tr className="hover:bg-default-50/40 transition">
              <td className="px-4 py-3" style={{ paddingLeft: `${16 + depth * 24}px` }}>
                <button
                  type="button"
                  onClick={() => setCollapsedMenus(prev => ({ ...prev, [node.id]: !prev[node.id] }))}
                  className="inline-flex items-center gap-2 text-left transition hover:text-primary"
                >
                  {isCollapsed ? (
                    <LuChevronRight className="size-3.5 shrink-0 text-default-500" />
                  ) : (
                    <LuChevronDown className="size-3.5 shrink-0 text-default-500" />
                  )}
                  <span className="font-semibold text-default-900">{node.label}</span>
                  <span className="text-[13px] font-normal text-default-400">
                    {leaves.length} {leaves.length === 1 ? 'module' : 'modules'}
                  </span>
                </button>
              </td>
              <td className="px-3 py-3 text-center">
                {renderToggleCell(allView, () => toggleGroupAction(node, 'can_view', !allView), `Toggle view for ${node.label}`)}
              </td>
              <td className="px-3 py-3 text-center">
                {renderToggleCell(allAdd, () => toggleGroupAction(node, 'can_add', !allAdd), `Toggle add for ${node.label}`)}
              </td>
              <td className="px-3 py-3 text-center">
                {renderToggleCell(allEdit, () => toggleGroupAction(node, 'can_edit', !allEdit), `Toggle edit for ${node.label}`)}
              </td>
              <td className="px-3 py-3 text-center">
                {renderToggleCell(allDelete, () => toggleGroupAction(node, 'can_delete', !allDelete), `Toggle delete for ${node.label}`)}
              </td>
              <td className="px-3 py-3 text-center" />
              <td className="px-4 py-3 text-center">
                <button
                  type="button"
                  onClick={() => toggleAllForGroup(node, !isFull)}
                  className="min-w-[84px] whitespace-nowrap rounded-full border border-default-200 bg-white px-3 py-1 text-xs font-medium text-default-700 transition hover:bg-default-50"
                >
                  {accessLabel}
                </button>
              </td>
            </tr>
            {!isCollapsed && renderPermissionRows(node.children, depth + 1)}
          </Fragment>
        );
      }

      const modKey = node.permKey || node.id;
      const perm = permissions[modKey] || EMPTY_PERM;
      const hasApprovalToggle = modKey === 'hr.leave_management';
      const canApproveLeave = Boolean(permissions[LEAVE_APPROVAL_PERMISSION_KEY]?.can_view);
      const isFull = perm.can_view
        && perm.can_add
        && perm.can_edit
        && perm.can_delete
        && (!hasApprovalToggle || canApproveLeave);
      const sharedPeers = node.permKey ? SHARED_BACKEND_PEER_MAP.get(node.permKey) : undefined;
      const hasElevatedAction = perm.can_add || perm.can_edit || perm.can_delete;
      const accessLabel = getAccessBadgeLabel(perm.can_view, perm.can_add, perm.can_edit, perm.can_delete);

      return (
        <tr key={node.id} className="hover:bg-default-50/40 transition">
          <td
            className="px-4 py-3 text-default-800"
            style={{ paddingLeft: `${16 + depth * 24}px` }}
          >
            <div className="flex flex-col gap-1">
              <span className={depth === 0 ? 'font-semibold text-default-900' : 'font-medium text-default-800'}>
                {node.label}
              </span>
              {node.permKey === 'teacher_portal' ? (
                <span
                  className={`inline-flex w-fit max-w-full flex-wrap items-center rounded px-2 py-0.5 text-[11px] leading-snug whitespace-normal ${
                    hasElevatedAction || perm.can_view
                      ? 'bg-amber-50 font-medium text-amber-800 border border-amber-200'
                      : 'bg-default-100 text-default-600'
                  }`}
                >
                  Teacher-specific pages also require their respective module permissions for Attendance, Examinations, Assignments, and Study Materials.
                </span>
              ) : (
                sharedPeers &&
                sharedPeers.length > 0 && (
                  <span
                    className={`inline-flex w-fit max-w-full flex-wrap items-center rounded px-2 py-0.5 text-[11px] leading-snug whitespace-normal ${
                      hasElevatedAction
                        ? 'bg-amber-50 font-medium text-amber-800 border border-amber-200'
                        : 'bg-default-100 text-default-600'
                    }`}
                  >
                    {hasElevatedAction
                      ? `Note: Saving also shares ${node.backendModule} access with ${sharedPeers.join(', ')}`
                      : `Shared module (${node.backendModule}): ${sharedPeers.join(', ')}`}
                  </span>
                )
              )}
            </div>
          </td>
          <td className="px-3 py-3 text-center">
            {renderToggleCell(perm.can_view, () => toggleModuleAction(modKey, 'can_view', !perm.can_view), `View ${node.label}`)}
          </td>
          <td className="px-3 py-3 text-center">
            {renderToggleCell(perm.can_add, () => toggleModuleAction(modKey, 'can_add', !perm.can_add), `Add ${node.label}`)}
          </td>
          <td className="px-3 py-3 text-center">
            {renderToggleCell(perm.can_edit, () => toggleModuleAction(modKey, 'can_edit', !perm.can_edit), `Edit ${node.label}`)}
          </td>
          <td className="px-3 py-3 text-center">
            {renderToggleCell(perm.can_delete, () => toggleModuleAction(modKey, 'can_delete', !perm.can_delete), `Delete ${node.label}`)}
          </td>
          <td className="px-3 py-3 text-center">
            {hasApprovalToggle && renderToggleCell(canApproveLeave, () => toggleLeaveApproval(!canApproveLeave), `Grant leave approval access for ${node.label}`)}
          </td>
          <td className="px-4 py-3 text-center">
            <button
              type="button"
              onClick={() => toggleAllForModule(modKey, !isFull)}
              className="min-w-[84px] whitespace-nowrap rounded-full border border-default-200 bg-white px-3 py-1 text-xs font-medium text-default-700 transition hover:bg-default-50"
            >
              {accessLabel}
            </button>
          </td>
        </tr>
      );
    });

  return (
    <>
      <PageMeta title={permissionsOnly ? 'Manage Access | Administration' : isEditing ? 'Edit Role | Administration' : 'Create Role | Administration'} />
      <main className="space-y-5">
        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center justify-end">
          <div className="flex flex-wrap items-center gap-2.5">
            {!permissionsOnly && (
              <Link
                to={returnTo}
                className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3.5 py-2 text-sm font-medium text-default-700 shadow-sm transition hover:bg-default-50"
              >
                <LuArrowLeft className="size-4" />
                Back to List
              </Link>
            )}
            {!permissionsOnly && (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleSubmit}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-primary/90 disabled:opacity-50"
              >
                <LuSave className="size-4" />
                {isSubmitting ? 'Saving...' : isEditing ? 'Update Permissions' : 'Save & Create Role'}
              </button>
            )}
          </div>
        </div>

        {permissionsOnly && (
          <section className="card p-4">
            <label className="block max-w-xl text-sm font-medium text-default-800">
              Select Role
              <SearchableSelect
                className={`${inputClass} mt-2`}
                value={selectedRoleId}
                disabled={isLoading}
                onChange={event => {
                  const nextRoleId = event.target.value;
                  setSelectedRoleId(nextRoleId);
                  setExistingRole(null);
                  setPermissions({});
                  const nextParams = new URLSearchParams(searchParams);
                  if (nextRoleId) nextParams.set('roleId', nextRoleId);
                  else nextParams.delete('roleId');
                  setSearchParams(nextParams, { replace: true });
                }}
              >
                <option value="">Choose a role to manage access</option>
                {manageableRoles.map(role => (
                  <option key={role.id} value={role.id}>
                    {role.name}{role.parent_role_name ? ` (Under ${role.parent_role_name})` : ''}
                  </option>
                ))}
              </SearchableSelect>
            </label>
            {!canEditAccess && (
              <p className="mt-2 text-sm text-amber-700">You have view access only; editing permissions is not allowed.</p>
            )}
          </section>
        )}

        {isLoading ? (
          <div className="py-20 text-center text-sm text-default-500">Loading roles and permissions...</div>
        ) : permissionsOnly && !existingRole ? (
          <div className="card py-12 text-center text-sm text-default-500">
            Select a role above to view and manage its permissions.
          </div>
        ) : (
          <div className="space-y-4">
            {!permissionsOnly && (
              <FormStepTabs
                sections={formSections}
                activeSection={activeSection}
                onSelect={goToSection}
              />
            )}

            {/* Form */}
            <form onSubmit={handleSubmit} className="min-w-0 space-y-5">
              {/* SECTION 1: ROLE DETAILS */}
              {!permissionsOnly && activeSection === formSections[0].id && <FormSection id="role-details" title="1. Role Identity & Details" icon={LuShieldCheck}>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-default-700">
                      Role Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      disabled={existingRole?.is_system}
                      value={name}
                      maxLength={100}
                      onChange={e => setName(e.target.value)}
                      placeholder="e.g. Lead Course Coordinator"
                      className={`${inputClass} ${existingRole?.is_system ? 'bg-default-100' : ''}`}
                    />
                    {existingRole?.is_system && (
                      <p className="text-[11px] text-amber-600 font-medium mt-1">
                        Default system role name is protected, but you can customize its permissions below.
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-default-700">Role Purpose / Description</label>
                    <input
                      type="text"
                      value={description}
                      maxLength={1000}
                      onChange={e => setDescription(e.target.value)}
                      placeholder="Summary of responsibilities and scope"
                      className={inputClass}
                    />
                  </div>

                  {!existingRole?.is_system && (
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-default-700">
                        Parent Role (Hierarchy / Reports To)
                      </label>
                      <SearchableSelect
                        value={parentRoleId}
                        onChange={e => setParentRoleId(e.target.value)}
                        className={inputClass}
                      >
                        {isFullAdmin && <option value="">Top Level (Root Role)</option>}
                        {availableParentRoles.map(r => (
                          <option key={r.id} value={r.id}>
                            {'— '.repeat(r.depth)}
                            {r.name}
                            {r.parent_role_name ? ` (Under ${r.parent_role_name})` : ''}
                          </option>
                        ))}
                      </SearchableSelect>
                      <p className="mt-1 text-[11px] text-default-500">
                        Users with the parent role will be able to view and manage staff assigned to this role (e.g., HOD &rarr; Manager &rarr; Staff).
                      </p>
                    </div>
                  )}
                </div>
                <FormStepFooter sections={formSections} stepIndex={0} onSelect={goToSection} />
              </FormSection>}

              {/* SECTION 2: PERMISSIONS MATRIX */}
              {(permissionsOnly || activeSection === formSections[1].id) && (
              <>
              <div id="role-permissions" className="rounded-xl border border-default-200 bg-white p-5 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-default-900">Module permissions</h3>
                    <p className="text-[13px] text-default-500">
                      Choose what this role can do. Add, edit and delete also turn on view.
                    </p>
                  </div>
                  <div className="relative w-full sm:w-64 shrink-0">
                    <LuSearch className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-default-400" />
                    <input
                      type="text"
                      value={moduleSearch}
                      onChange={e => setModuleSearch(e.target.value)}
                      placeholder="Search modules"
                      className="w-full rounded-lg border border-default-200 bg-white py-2 pe-3 ps-9 text-sm text-default-800 placeholder-default-400 outline-none focus:border-primary"
                    />
                  </div>
                </div>

                <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2 text-xs text-amber-900">
                  <button
                    type="button"
                    onClick={() => setShowNoticeDetails(prev => !prev)}
                    className="flex w-full items-center gap-1.5 text-left font-medium"
                  >
                    {showNoticeDetails ? <LuChevronDown className="size-3.5 shrink-0" /> : <LuChevronRight className="size-3.5 shrink-0" />}
                    <span>Some modules share data. Saving may grant access across linked modules.</span>
                  </button>
                  {showNoticeDetails && (
                    <p className="mt-1.5 ps-5 text-amber-800">
                      For example, <strong>Courses &amp; Fees</strong> and <strong>Subjects</strong>, or <strong>Classes &amp; Batches</strong> and <strong>Classroom Management</strong> share backend resources. UI action buttons follow each row&apos;s own checkboxes, while saving a role aggregates API access across linked modules.
                    </p>
                  )}
                </div>

                <fieldset disabled={permissionsOnly && !canEditAccess}>
                  <div className="border border-default-200 rounded-xl overflow-x-auto bg-white">
                    <table className="w-full text-start text-sm">
                      <thead className="border-b border-default-200 bg-default-50/70 text-xs font-medium text-default-500">
                        <tr>
                          <th className="px-4 py-3 text-start">Module</th>
                          <th className="px-3 py-3 text-center whitespace-nowrap">View</th>
                          <th className="px-3 py-3 text-center whitespace-nowrap">Add</th>
                          <th className="px-3 py-3 text-center whitespace-nowrap">Edit</th>
                          <th className="px-3 py-3 text-center whitespace-nowrap">Delete</th>
                          <th className="px-3 py-3 text-center whitespace-nowrap">Approve</th>
                          <th className="px-4 py-3 text-center whitespace-nowrap">Access</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-default-100 text-sm text-default-800">
                        {visiblePermissionTree.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="px-4 py-10 text-center text-sm text-default-500">
                              No modules match "{moduleSearch}".
                            </td>
                          </tr>
                        ) : (
                          renderPermissionRows(visiblePermissionTree)
                        )}
                      </tbody>
                    </table>
                  </div>
                </fieldset>
              </div>

              {/* Bottom Summary & Actions */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-default-900 px-5 py-3.5 text-white shadow-sm">
                <p className="text-sm font-medium text-default-100">
                  Access granted in {grantedAreasCount} of {MENU_PERMISSION_TREE.length} areas
                </p>
                <div className="flex items-center gap-2.5">
                  {!permissionsOnly && (
                    <button
                      type="button"
                      onClick={() => goToSection(formSections[0])}
                      className="rounded-lg border border-default-700 bg-default-800/60 px-4 py-2 text-sm font-medium text-default-200 hover:bg-default-800 transition"
                    >
                      Previous
                    </button>
                  )}
                  {!permissionsOnly && (
                    <Link
                      to={returnTo}
                      className="rounded-lg border border-default-700 bg-default-800/60 px-4 py-2 text-sm font-medium text-default-200 hover:bg-default-800 transition"
                    >
                      Discard changes
                    </Link>
                  )}
                  <button
                    type="submit"
                    disabled={isSubmitting || (permissionsOnly && (!existingRole || !canEditAccess))}
                    className="rounded-lg bg-primary px-5 py-2 text-sm font-medium text-white shadow-sm hover:bg-primary/90 disabled:opacity-50 transition flex items-center gap-1.5"
                  >
                    <LuSave className="size-4" />
                    {isSubmitting ? 'Saving...' : isEditing ? 'Save role' : 'Create role'}
                  </button>
                </div>
              </div>
              </>
              )}
            </form>
          </div>
        )}
      </main>
    </>
  );
};

export default RoleCreatePage;
