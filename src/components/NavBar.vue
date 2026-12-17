<script setup>
import { useUserStore } from '@/stores/userStore.js'
import { useThemeStore } from '@/stores/themeStore'
import { useRouter } from 'vue-router'
import { computed, ref } from 'vue'
import ThemeToggle from '@/components/ThemeToggle.vue'
import { BUDGET_UPLOAD_ROLES } from '@/router/index.js'
import logoLight from '@/assets/logo.svg'
import logoDark from '@/assets/logo-dark.svg'

const router = useRouter()
const userStore = useUserStore()
const themeStore = useThemeStore()
const menuOpen = ref(false)
const openDropdown = ref(null)
const openSubmenu = ref(null)
const userMenuOpen = ref(false)

const logoSrc = computed(() => (themeStore.isDark ? logoDark : logoLight))

const logout = async () => {
  userStore.logout()
  router.push({ name: 'Login' })
}

const hasToken = computed(() => userStore.token)

const userFullName = computed(() => {
  return userStore.user ? `${userStore.user.first_name} ${userStore.user.last_name}` : ''
})

const toggleMenu = () => {
  menuOpen.value = !menuOpen.value
}

const closeMenu = () => {
  menuOpen.value = false
}

const toggleSubmenu = (name) => {
  openSubmenu.value = openSubmenu.value === name ? null : name
}

const toggleDropdown = (name) => {
  openDropdown.value = openDropdown.value === name ? null : name
  // Al cambiar de grupo (o cerrar), el submenu interno se contrae.
  openSubmenu.value = null
}

const closeDropdowns = () => {
  openDropdown.value = null
  openSubmenu.value = null
}

const toggleUserMenu = () => {
  userMenuOpen.value = !userMenuOpen.value
}

const closeUserMenu = () => {
  userMenuOpen.value = false
}

const closeAllMenus = () => {
  closeMenu()
  closeDropdowns()
  closeUserMenu()
}

const navGroups = [
  {
    name: 'comercial',
    label: 'Comercial',
    accentColor: '#14a1d9',
    items: [
      { label: 'Viajes De Cliente', to: '/customerTrip', permission: 'low' },
      { label: 'Ordenes', to: '/order', permission: 'low' },
      { label: 'Facturas', to: '/invoice', permission: 'low' },
      { label: 'Envios', to: '/shipment', permission: 'low' },
      {
        // Referencias con colores, tallas y precios por temporada
        // (spec: referencias-colores-tallas-precios-frontend.md §4).
        label: 'Referencias',
        to: '/reference',
        permission: 'low'
      },
      {
        // Consulta de lista de precios por linea y temporada (FE-LINE-PRICES).
        // Movida de Administracion a Comercial (FE-NAV-SUBMENU).
        label: 'Lista de Precios',
        to: '/catalog/priceList',
        permission: 'mediumHigh'
      }
    ]
  },
  {
    // Módulo de Stock de Prendas (stock-prendas-inventario §4): BR-27,
    // cualquier usuario autenticado consulta y edita (igual que Referencias).
    name: 'inventario',
    label: 'Inventario',
    accentColor: '#e67e22',
    items: [
      { label: 'Stock', to: '/stock', permission: 'low' },
      { label: 'Bodegas', to: '/warehouse', permission: 'low' }
    ]
  },
  {
    name: 'gestion',
    label: 'Gestión',
    accentColor: '#7385e8',
    items: [
      { label: 'Actividades', to: '/activity', permission: 'low' },
      { label: 'Tareas', to: '/task', permission: 'low' }
    ]
  },
  {
    name: 'budget',
    label: 'Modulo Presupuestal',
    accentColor: '#1e8e5a',
    items: [
      {
        label: 'Planeación tributaria',
        to: '/budget/taxes',
        permission: 'high',
        roles: BUDGET_UPLOAD_ROLES
      },
      {
        label: 'Centro de Ingesta',
        to: '/budget/upload',
        // Gateo por escala de acceso + nombre de rol real (PQ-1):
        // hasPermission('high') deja pasar a 'Administrador' (all) y a los
        // roles con access_type 'high'; el rol 'Financiero' (contabilidad)
        // pasa por nombre. 'Gerente' ya no entra por nombre.
        permission: 'high',
        roles: BUDGET_UPLOAD_ROLES
      },
      {
        // Reglas Financieras (FE-S3-RULES §3.2): mismo gate que el Centro de
        // Ingesta; si el producto exige roles propios, se cambia en un solo
        // punto (R-2).
        label: 'Reglas Financieras',
        to: '/budget/rules',
        permission: 'high',
        roles: BUDGET_UPLOAD_ROLES
      },
      {
        // Planeación y Escenarios (FE-S4-BUDGET-PLANNING §3.2): mismo gate de
        // acceso al módulo que las hermanas. El item "Marcar Meta Activa" usa
        // un gate mas estricto (BUDGET_TARGET_ROLES) dentro de la vista.
        label: 'Planeación y Escenarios',
        to: '/budget/planning',
        permission: 'high',
        roles: BUDGET_UPLOAD_ROLES
      },
      {
        // Colaboradores — nómina (FE-S15-COLLAB §5): visible igual que
        // reglas/costos (mismo gate del módulo; la edición salarial fina la
        // decide el backend con COLLAB_*_ROLES + salary_masked).
        label: 'Colaboradores',
        to: '/budget/collaborators',
        permission: 'high',
        roles: BUDGET_UPLOAD_ROLES
      },
      {
        // Especificación 08 (padre 06, D1): catálogo CECO gestionable;
        // mismo gate del módulo presupuestal.
        label: 'Centros de Costo',
        to: '/budget/cost-centers',
        permission: 'high',
        roles: BUDGET_UPLOAD_ROLES
      },
      {
        // Deuda de financiación empresarial; separado de créditos de cartera.
        label: 'Financiación empresarial',
        to: '/budget/financing-credits',
        permission: 'high',
        roles: BUDGET_UPLOAD_ROLES
      }
    ]
  },
  {
    name: 'admin',
    label: 'Administración',
    accentColor: '#c21a1a',
    items: [
      { label: 'Cargas Masivas', to: '/bulkUpload', permission: 'mediumHigh' },
      { label: 'Consultas', to: '/queries', permission: 'mediumHigh' },
      { label: 'Eliminaciones', to: '/deletions', permission: 'high' },
      {
        // Submenu de catalogos (FE-NAV-SUBMENU): segundo nivel con los
        // catalogos de la normalizacion de referencias.
        label: 'Catálogos',
        children: [
          {
            // Catálogos de la normalización de referencias
            // (colores, tallas con escala por línea y tipos de precio).
            label: 'Catálogo de Colores',
            to: '/catalog/colors',
            permission: 'mediumHigh'
          },
          {
            label: 'Catálogo de Tallas',
            to: '/catalog/sizes',
            permission: 'mediumHigh'
          },
          {
            label: 'Tipos de Precio',
            to: '/catalog/priceTypes',
            permission: 'mediumHigh'
          },
          {
            // Colecciones de temporada por línea (FE-COLLECTIONS-ADMIN §RF-01).
            label: 'Colecciones',
            to: '/catalog/collections',
            permission: 'mediumHigh'
          }
        ]
      }
    ]
  }
]

/**
 * FE-NAV-SUBMENU: visibilidad de un item. Items con `children`
 * devuelven copia con hijos filtrados por permiso (o null si ninguno
 * es visible). Items planos: misma semantica previa (permiso O roles).
 */
const visibleItem = (item) => {
  if (item.children) {
    const children = item.children.filter((child) => userStore.hasPermission(child.permission))
    return children.length > 0 ? { ...item, children } : null
  }
  if (userStore.hasPermission(item.permission)) return item
  // Gateo adicional por nombre de rol para items que lo declaren
  // (Módulo Presupuestal: gerencia/contabilidad con access < high).
  return item.roles?.length ? (userStore.hasRole(item.roles) ? item : null) : null
}

const visibleGroups = computed(() => {
  return navGroups
    .map((group) => ({ ...group, items: group.items.map(visibleItem).filter(Boolean) }))
    .filter((group) => group.items.length > 0)
})
</script>

<template>
  <div class="header">
    <div :class="{ 'logo-logged': hasToken, 'logo-login': !hasToken }">
      <img :src="logoSrc" alt="Logo" />
    </div>
    <button class="hamburger" @click="toggleMenu" aria-label="Menú de navegación" v-if="hasToken">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <line x1="3" y1="6" x2="21" y2="6" />
        <line x1="3" y1="12" x2="21" y2="12" />
        <line x1="3" y1="18" x2="21" y2="18" />
      </svg>
    </button>
    <nav v-show="hasToken" class="nav" :class="{ 'nav-open': menuOpen }">
      <button class="hamburger-close" @click="closeMenu" aria-label="Cerrar menú">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <line x1="18" y1="6" x2="6" y2="18" />
          <line x1="6" y1="6" x2="18" y2="18" />
        </svg>
      </button>
      <div>
        <ul>
          <li v-if="userStore.hasPermission('low')" class="button-nav">
            <RouterLink to="/" @click="closeAllMenus" style="--accent: #14a1d9">Home</RouterLink>
          </li>
          <li v-if="userStore.hasPermission('low')" class="button-nav">
            <RouterLink to="/customer" @click="closeAllMenus" style="--accent: #a5d5b7"
              >Clientes</RouterLink
            >
          </li>
          <li v-for="group in visibleGroups" :key="group.name" class="dropdown">
            <button
              class="dropdown-toggle"
              @click="toggleDropdown(group.name)"
              :style="{ '--accent': group.accentColor }"
            >
              {{ group.label }}
              <span class="arrow">▼</span>
            </button>
            <ul v-show="openDropdown === group.name" class="dropdown-menu">
              <li
                v-for="item in group.items"
                :key="item.label"
                class="button-nav"
                :class="{ 'submenu-item': item.children }"
              >
                <template v-if="item.children">
                  <button
                    class="submenu-toggle"
                    :style="{ '--accent': group.accentColor }"
                    :aria-expanded="openSubmenu === item.label ? 'true' : 'false'"
                    @click="toggleSubmenu(item.label)"
                  >
                    {{ item.label }}
                    <span class="arrow submenu-arrow" :class="{ open: openSubmenu === item.label }"
                      >&#9654;</span
                    >
                  </button>
                  <ul v-show="openSubmenu === item.label" class="submenu">
                    <li v-for="child in item.children" :key="child.to" class="button-nav">
                      <RouterLink :to="child.to" @click="closeAllMenus">{{
                        child.label
                      }}</RouterLink>
                    </li>
                  </ul>
                </template>
                <RouterLink v-else :to="item.to" @click="closeAllMenus">{{
                  item.label
                }}</RouterLink>
              </li>
            </ul>
          </li>
          <li v-if="hasToken" class="dropdown user-dropdown">
            <button
              class="dropdown-toggle user-toggle"
              @click="toggleUserMenu"
              :style="{ '--accent': '#0d6ba6' }"
            >
              {{ userFullName }}
              <span class="arrow">▼</span>
            </button>
            <ul v-show="userMenuOpen" class="dropdown-menu user-dropdown-menu">
              <li class="button-nav">
                <RouterLink :to="{ name: 'UserDetail' }" @click="closeAllMenus"
                  >Mi Perfil</RouterLink
                >
              </li>
              <li class="button-nav theme-toggle-item">
                <ThemeToggle />
              </li>
              <li class="button-nav logout"><div @click="logout">Cerrar Sesion</div></li>
            </ul>
          </li>
        </ul>
      </div>
    </nav>
  </div>
</template>

<style scoped>
.header {
  display: flex;
  flex-direction: column;
  align-items: center;
}

@media (min-width: 768px) {
  .header {
    flex-direction: row;
    justify-content: space-between;
    align-items: center;
    padding: 0 1rem;
  }
}

.logo-login {
  padding-right: 1.5rem;
}

.logo-login img {
  width: 200px;
  margin-bottom: 0px;
  padding-bottom: 10px;
}

.logo-logged {
  padding-right: 1.5rem;
}

.logo-logged img {
  width: 100px;
  margin-bottom: 0px;
  padding-bottom: 10px;
}

@media (min-width: 768px) {
  .logo-logged {
    border-right: 1px solid rgba(255, 255, 255, 0.15);
    padding-right: 1.5rem;
    margin-right: 0.5rem;
  }
  .logo-login {
    border-right: 1px solid rgba(255, 255, 255, 0.15);
    padding-right: 1.5rem;
    margin-right: 0.5rem;
  }
}

.hamburger {
  display: none;
  background: none;
  border: none;
  cursor: pointer;
  padding: 8px;
  color: var(--text-white);
  align-items: center;
  justify-content: center;
}

.hamburger-close {
  display: none;
  background: none;
  border: none;
  cursor: pointer;
  padding: 8px;
  color: var(--text-white);
  align-self: flex-end;
}

nav {
  padding: 0px 10px 0px 10px;
  box-shadow: 0 1px 6px var(--shadow);
  margin-bottom: 10px;
  width: 100%;
}

@media (max-width: 767px) {
  .hamburger {
    display: flex;
  }
  .hamburger-close {
    display: flex;
  }
  nav {
    display: none;
  }
  nav.nav-open {
    display: block;
  }
}

ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  justify-content: left;
}

@media (max-width: 767px) {
  ul {
    flex-direction: column;
  }
}

li {
  margin: 2px;
  display: flex;
  align-items: center;
}

.dropdown {
  position: relative;
}

.dropdown-toggle {
  color: var(--text-white);
  text-decoration: none;
  padding: 8px 10px;
  padding-left: 13px;
  border-radius: 5px;
  cursor: pointer;
  transition: background-color 0.2s ease-in-out;
  background: none;
  border: none;
  font-size: inherit;
  font-family: inherit;
  display: flex;
  align-items: center;
  gap: 4px;
  border-left: 3px solid var(--accent, transparent);
}

.dropdown-toggle:hover {
  background-color: var(--light-color-opposite-two);
}

.arrow {
  font-size: 0.6rem;
  transition: transform 0.2s;
}

.dropdown-menu {
  position: absolute;
  top: 100%;
  left: 0;
  background-color: var(--dark-color);
  border-radius: 5px;
  box-shadow: 0 4px 8px rgba(0, 0, 0, 0.2);
  min-width: 180px;
  z-index: 100;
  padding: 4px;
}

@media (max-width: 767px) {
  .dropdown-menu {
    position: static;
    box-shadow: none;
    background-color: transparent;
    padding: 1rem;
  }
}

.dropdown-menu li {
  margin-right: 4px;
  padding: 4px;
  border-bottom: 2px solid rgba(255, 255, 255, 0.1);
  border-left: 4px solid rgba(255, 255, 255, 0.5);
}

.dropdown-menu li:first-child {
  border-top: 2px solid rgba(255, 255, 255, 0.1);
}

.dropdown-menu .button-nav a {
  padding: 8px 16px;
  display: block;
}

/* FE-NAV-SUBMENU: toggle del submenu "Catalogos". Mismo look que los
   enlaces del dropdown (fondo transparente, sin borde, ancho completo,
   texto a la izquierda, tipografia/color de .button-nav a y su --accent),
   con la flecha del acordeon a la derecha. */
.dropdown-menu .submenu-toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  box-sizing: border-box;
  text-align: left;
  background: transparent;
  border: none;
  border-left: 3px solid var(--accent, transparent);
  border-radius: 5px;
  color: var(--text-white);
  font: inherit;
  line-height: inherit;
  letter-spacing: inherit;
  padding: 8px 16px;
  cursor: pointer;
  transition: background-color 0.2s ease-in-out;
}

.dropdown-menu .submenu-toggle:hover {
  background-color: var(--light-color-opposite-two);
}

/* RF-07: sin anillo de foco persistente tras el clic (el "cambia
   color"); teclado: contorno visible SOLO con :focus-visible. */
.dropdown-menu .submenu-toggle:focus {
  outline: none;
}

.dropdown-menu .submenu-toggle:focus-visible {
  outline: 2px solid var(--accent, transparent);
  outline-offset: -2px;
}

/* Flecha del acordeon: rota 90 grados (apunta hacia abajo) al abrir. */
.submenu-arrow {
  font-size: 0.7em;
  transition: transform 0.15s ease;
}

.submenu-arrow.open {
  transform: rotate(90deg);
}

/* Segundo nivel: lista vertical indentada dentro del dropdown (el ul
   base es flex-row; hereda tema oscuro y menu movil sin estilos
   especiales). */
.submenu {
  display: block;
  padding-left: 1rem;
}

/* El li con submenu apila toggle + hijos en vertical (el li base es
   flex-row) y evita que el hover de un hijo inunde todo el grupo. */
.submenu-item {
  flex-direction: column;
  align-items: stretch;
}

.dropdown-menu li.submenu-item:hover {
  background-color: transparent;
}

.user-dropdown {
  margin-left: auto;
}

.user-dropdown-menu {
  right: 0;
  left: auto;
}

.button-nav,
a {
  color: var(--text-white);
  text-decoration: none;
  color: var(--text-white);
  padding: 8px 10px;
  padding-left: 13px;
  border-radius: 5px;
  cursor: pointer;
  transition: background-color 0.2s ease-in-out;
  border-left: 3px solid var(--accent, transparent);
}

.button-nav:hover,
a:hover {
  background-color: var(--light-color-opposite-two);
}

.button-nav.router-link-active,
a.router-link-active {
  font-weight: bold;
}

.theme-toggle-item {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 8px 16px;
  cursor: default;
}

.theme-toggle-item:hover {
  background-color: none;
}
</style>
