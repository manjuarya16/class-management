import { Link, useLocation } from 'react-router-dom';
import { LuChevronRight } from 'react-icons/lu';
import { menuItemsData, type MenuItemType } from './menu';

const isItemActive = (item: MenuItemType, pathname: string): boolean => {
  if (item.href && pathname === item.href) return true;
  if (item.children) {
    return item.children.some(child => isItemActive(child, pathname));
  }
  return false;
};

const MenuItemWithChildren = ({ item }: { item: MenuItemType }) => {
  const { pathname } = useLocation();
  const Icon = item.icon;

  const isActive = isItemActive(item, pathname);

  return (
    <li className={`menu-item hs-accordion ${isActive ? 'active' : ''}`}>
      <button
        className={`hs-accordion-toggle menu-link ${isActive ? 'active' : ''}`}
      >
        {Icon && (
          <span className="menu-icon">
            <Icon />
          </span>
        )}
        <span className="menu-text">{item.label}</span>
        <span className="menu-arrow">
          <LuChevronRight />
        </span>
      </button>

      <ul
        className={`sub-menu hs-accordion-content hs-accordion-group ${
          isActive ? 'block' : 'hidden'
        }`}
      >
        {item.children?.map((child: MenuItemType) =>
          child.children ? (
            <MenuItemWithChildren key={child.key} item={child} />
          ) : (
            <MenuItem key={child.key} item={child} />
          )
        )}
      </ul>
    </li>
  );
};

const MenuItem = ({ item }: { item: MenuItemType }) => {
  const { pathname } = useLocation();
  const Icon = item.icon;
  const isActive = pathname === item.href;

  return (
    <li className={`menu-item ${isActive ? 'active' : ''}`}>
      <Link to={item.href ?? '#'} className={`menu-link ${isActive ? 'active' : ''}`}>
        {Icon && (
          <span className="menu-icon">
            <Icon />
          </span>
        )}
        <div className="menu-text">{item.label}</div>
      </Link>
    </li>
  );
};

const getRoleAwareMenuItems = (): MenuItemType[] => {
  let roleName = '';
  try {
    const user = JSON.parse(localStorage.getItem('user') || '{}') as {
      role_name?: unknown;
      designation?: unknown;
    };
    roleName = [user.role_name, user.designation]
      .filter((value): value is string => typeof value === 'string')
      .join(' ')
      .toLowerCase()
      .replace(/[_-]+/g, ' ')
      .trim();
  } catch {
    roleName = '';
  }
  const isAdmin = roleName.includes('institution admin') || roleName.includes('super admin');
  const allowedAttendanceItems = isAdmin
    ? null
    : roleName.includes('teacher')
      ? new Set(['Student Attendance', 'My Attendance'])
      : new Set(['My Attendance']);

  const filterItems = (items: MenuItemType[]): MenuItemType[] => items.flatMap((item) => {
    if (allowedAttendanceItems && ['Student Attendance', 'Employee Attendance', 'Leave Management', 'Attendance Reports'].includes(item.key)) {
      return allowedAttendanceItems.has(item.key) ? [item] : [];
    }
    if (!item.children) return [item];
    return [{ ...item, children: filterItems(item.children) }];
  });
  return filterItems(menuItemsData);
};

const AppMenu = () => {
  const menuItems = getRoleAwareMenuItems();
  return (
    <ul className="side-nav p-3 hs-accordion-group">
      {menuItems.map((item: MenuItemType) =>
        item.isTitle ? (
          <li className="menu-title" key={item.key}>
            <span>{item.label}</span>
          </li>
        ) : item.children ? (
          <MenuItemWithChildren key={item.key} item={item} />
        ) : (
          <MenuItem key={item.key} item={item} />
        )
      )}
    </ul>
  );
};

export default AppMenu;
