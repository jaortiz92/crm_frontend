# Especificacion Frontend: Submenu de Catálogos en Administracion y Lista de Precios en Comercial

**ID de funcionalidad:** FE-NAV-SUBMENU
**Version:** 1.2 - **Fecha:** 2026-12-04
**Historial:** v1.0 (2026-12-04) entrega inicial implementada - v1.1 (2026-12-04) RF-07: paridad visual del toggle "Catálogos" con las filas planas del dropdown - v1.2 (2026-12-04) RF-07b: elevacion de especificidad; la regla global de button de main.css (:root[data-theme='dark'] button, 0,2,1) pintaba el toggle por encima del scoped (0,2,0); selectores elevados bajo .dropdown-menu (0,3,0/0,4,0).
**Historia de usuario:** "Como usuario quiero un sub menu en Administracion para agrupar los catalogos, y que Lista de Precios quede en Comercial."
**Complejidad estimada:** BAJA (medio dia: un solo archivo, NavBar.vue)
**Convenciones obligatorias:** `AGENTS.md` - Vue 3 `<script setup>` sin TypeScript, alias `@` -> `src/`, ESLint `plugin:vue/vue3-essential` + Prettier (skip-formatting).

> Supuestos aprobados por el usuario (2026-12-04): submenu "Catálogos" con Catálogo de Colores, Catálogo de Tallas, Tipos de Precio y Colecciones; comportamiento acordeon con clic; hijos conservan permiso mediumHigh y el submenu se oculta si ningun hijo es visible; "Lista de Precios" pasa a Comercial conservando mediumHigh; solo NavBar.vue; mismo look & feel; sin tests nuevos (sin precedente de NavBar.test.js).

---

## 1. Objetivo

1. **Submenu "Catálogos"** dentro del dropdown de **Administracion**: los 4 catalogos de la normalizacion de referencias pasan a un segundo nivel (acordeon) dejando el primer nivel con Cargas Masivas, Consultas y Eliminaciones.
2. **Mover "Lista de Precios"** del grupo Administracion al grupo **Comercial** (despues de "Referencias"), conservando su permiso `mediumHigh`.

## 2. Contexto verificado en el codigo (2026-12-04)

| Elemento | Estado actual |
|---|---|
| `navGroups` (script) | 4 grupos: `comercial` (Viajes De Cliente, Ordenes, Facturas, Envios, Referencias - permiso `low`), `gestion`, `budget`, `admin` (Cargas Masivas, Consultas, Eliminaciones, Catálogo de Colores, Catálogo de Tallas, Tipos de Precio, Colecciones, Lista de Precios) |
| Render | Cada grupo es un `<li class="dropdown">` con `dropdown-toggle` (clic, `toggleDropdown(group.name)`) y UN solo nivel: `dropdown-menu` con `v-for item in group.items` y `:key="item.to"` |
| Visibilidad | `visibleGroups` (computed) filtra items por `userStore.hasPermission(item.permission)` o `item.roles` (`hasRole`); grupos vacios se ocultan. NO soporta items con hijos |
| Estado de menus | `menuOpen` (movil), `openDropdown` (grupo activo), `userMenuOpen`; `closeDropdowns`/`closeAllMenus` cierran todo |
| Movil | nav vertical bajo 768px (hamburguesa); mismos dropdowns |
| Rutas | `/catalog/priceList` y los 4 catalogos YA existen (FE-LINE-PRICES / specs anteriores): este spec NO toca el router |

## 3. Alcance

| Dentro | Fuera |
|---|---|
| Submenu anidado (datos + render + permisos + estilos) en `NavBar.vue` | Cambios de rutas/router/stores/backend |
| Mover el item "Lista de Precios" a Comercial | Cambiar permisos existentes (se conservan tal cual) |
| Ajuste de `visibleGroups` para soportar hijos | Segundo nivel de anidacion dentro de hijos (children de children) |
| | Tests nuevos (sin precedente de NavBar.test.js; verificacion manual) |

## 4. Requisitos funcionales

### RF-01 - Datos del submenu

En el grupo `admin`, reemplazar los 4 items de catalogo por un item con `children` (al final, despues de "Eliminaciones"):

```javascript
items: [
  { label: 'Cargas Masivas', to: '/bulkUpload', permission: 'mediumHigh' },
  { label: 'Consultas', to: '/queries', permission: 'mediumHigh' },
  { label: 'Eliminaciones', to: '/deletions', permission: 'high' },
  {
    // Submenu de catalogos (FE-NAV-SUBMENU): segundo nivel con los
    // catalogos de la normalizacion de referencias.
    label: 'Catálogos',
    children: [
      { label: 'Catálogo de Colores', to: '/catalog/colors', permission: 'mediumHigh' },
      { label: 'Catálogo de Tallas', to: '/catalog/sizes', permission: 'mediumHigh' },
      { label: 'Tipos de Precio', to: '/catalog/priceTypes', permission: 'mediumHigh' },
      { label: 'Colecciones', to: '/catalog/collections', permission: 'mediumHigh' }
    ]
  }
]
```

(Las etiquetas con tilde existentes del archivo - "Catálogo de Colores", "Catálogo de Tallas" - se conservan tal cual: moverlas, no reescribirlas.)

### RF-02 - Mover "Lista de Precios" a Comercial

Eliminar el item del grupo `admin` y agregarlo al final del grupo `comercial` (despues de "Referencias"):

```javascript
{
  // Consulta de lista de precios por linea y temporada (FE-LINE-PRICES).
  // Movida de Administracion a Comercial (FE-NAV-SUBMENU).
  label: 'Lista de Precios',
  to: '/catalog/priceList',
  permission: 'mediumHigh'
}
```

### RF-03 - Visibilidad con hijos

`visibleGroups` debe soportar items con `children`: filtrar los hijos por `hasPermission`, devolver una copia del item con los hijos visibles, u ocultar el item completo si ningun hijo es visible. Los items planos conservan la semantica actual (permiso O roles):

```javascript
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
  return item.roles?.length ? (userStore.hasRole(item.roles) ? item : null) : null
}

const visibleGroups = computed(() => {
  return navGroups
    .map((group) => ({ ...group, items: group.items.map(visibleItem).filter(Boolean) }))
    .filter((group) => group.items.length > 0)
})
```

### RF-04 - Estado y comportamiento del acordeon

```javascript
const openSubmenu = ref(null)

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
```

(`closeAllMenus` ya llama a `closeDropdowns`: no requiere cambios.)

### RF-05 - Render del submenu

Reemplazar el bloque interior del `dropdown-menu` de los grupos: la clave pasa de `item.to` a `item.label` (los items de submenu no tienen `to`):

```html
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
        <span class="arrow submenu-arrow" :class="{ open: openSubmenu === item.label }">&#9654;</span>
      </button>
      <ul v-show="openSubmenu === item.label" class="submenu">
        <li v-for="child in item.children" :key="child.to" class="button-nav">
          <RouterLink :to="child.to" @click="closeAllMenus">{{ child.label }}</RouterLink>
        </li>
      </ul>
    </template>
    <RouterLink v-else :to="item.to" @click="closeAllMenus">{{ item.label }}</RouterLink>
  </li>
</ul>
```

### RF-06 - Estilos (adaptar a las clases/variables existentes del archivo)

Requisitos visuales (el agente adapta a los estilos scoped existentes para mantener el look & feel):

- `.submenu-toggle`: boton con el MISMO look que los enlaces del dropdown (fondo transparente, sin borde, ancho completo, texto a la izquierda, misma tipografia/color que `.button-nav a` y su `--accent`), con `cursor: pointer` y la flecha a la derecha (`justify-content: space-between`).
- `.submenu-arrow`: flecha pequena (0.7em) con `transition: transform 0.15s ease`; con la clase `.open` rota 90 grados (apunta hacia abajo al expandir).
- `.submenu`: lista vertical dentro del dropdown con indentacion (`padding-left`, p. ej. 1rem o el equivalente al padding de los items) para distinguir el segundo nivel.
- Movil y tema oscuro: sin estilos especiales (hereda); verificar visualmente.

**NOTA DE CODIFICACION (U+00E1/U+00F3):** las etiquetas llevan tildes ("Catálogos" con tilde en la primera a, "Catálogo de Colores/Tallas" ya existentes). Si al editar `NavBar.vue` tu herramienta corrompe tildes (verificar read-back; buscar U+FFFD), usa los literales JS con escape (`'Cat\u00e1logos'`) o conserva el texto existente sin reescribirlo. Los labels EXISTENTES de items que solo se mueven (Catálogo de Colores/Tallas, Lista de Precios) NO deben reescribirse: cortar y pegar las entradas completas.

### Reglas de negocio

| ID | Regla |
|---|---|
| BR-NS-01 | El submenu muestra SOLO hijos visibles por permiso; sin hijos visibles el item completo se oculta |
| BR-NS-02 | Los permisos NO cambian: hijos mediumHigh, Lista de Precios mediumHigh (solo cambia su ubicacion de grupo) |
| BR-NS-03 | Acordeon: un subgrupo abierto a la vez (`openSubmenu` con nombre); cambiar de grupo o cerrar menus contrae el submenu |
| BR-NS-04 | Navegar desde cualquier enlace (grupo o hijo) cierra todo (`closeAllMenus`) |
| BR-NS-05 | Nivel unico de anidacion: `children` no soporta hijos (fuera de alcance) |

## 5. Cambios requeridos - `src/components/NavBar.vue` (unico archivo)

1. Script: reestructurar `navGroups` (RF-01/RF-02), agregar `visibleItem` y actualizar `visibleGroups` (RF-03), agregar `openSubmenu`/`toggleSubmenu` y ajustar `toggleDropdown`/`closeDropdowns` (RF-04).
2. Template: reemplazar el bloque del `dropdown-menu` de grupos (RF-05).
3. Estilos scoped: agregar `.submenu-toggle`, `.submenu-arrow`, `.submenu`, `.submenu-item` (RF-06).

## 6. Requisitos no funcionales

| ID | Requisito |
|---|---|
| NFR-01 | Reactividad intacta: `visibleGroups` recomputa con el estado del usuario |
| NFR-02 | Accesibilidad: `aria-expanded` en el toggle del submenu (mismo espiritu del aria-label del hamburguesa) |
| NFR-03 | UX: tema oscuro y menu movil funcionales; sin dependencias nuevas |
| NFR-04 | Compatibilidad: sin cambios en dev ni prod |

## 7. Criterios de aceptacion

| ID | Criterio (Given/When/Then) |
|---|---|
| AC-01 | Given usuario con escala >= mediumHigh -> "Catálogos" visible en Administracion; clic lo expande con los 4 catalogos; clic de nuevo lo contrae |
| AC-02 | Given clic en un hijo (p. ej. Colecciones) -> navega a su ruta y el menu, dropdown y submenu se cierran |
| AC-03 | Given usuario con escala < mediumHigh -> el submenu NO aparece (ningun hijo visible); si ademas no ve Cargas Masivas/Consultas, el grupo Administracion se oculta completo |
| AC-04 | Given usuario con escala >= mediumHigh -> "Lista de Precios" aparece en Comercial despues de "Referencias" y YA NO aparece en Administracion |
| AC-05 | Given submenu abierto y clic en otro grupo (o en el mismo toggle) -> el submenu se contrae |
| AC-06 | Given tema oscuro o menu movil -> el submenu se ve y funciona igual (flecha rota al abrir) |
| AC-07 | `npm run lint` y `npm test` pasan (NavBar no tiene suite propia: verificacion manual AC-01..AC-06) |

## 8. Limitaciones conocidas (aceptadas por el usuario)

- L-01: hijos filtrados SOLO por `permission` (sin `roles`); si un futuro hijo necesita roles, extender `visibleItem`.
- L-02: nivel unico de anidacion.
- L-03: sin tests nuevos de NavBar (sin precedente en la carpeta tests/).
- L-04: la ruta `/catalog/priceList` NO cambia (solo cambia el grupo del menu que la expone).

## 9. Trazabilidad

| Historia | RF | AC |
|---|---|---|
| Submenu de catalogos | RF-01, RF-03, RF-04, RF-05, RF-06 | AC-01..AC-03, AC-05, AC-06 |
| Lista de Precios en Comercial | RF-02 | AC-04 |
| Calidad | NFR-01..04 | AC-07 (lint/test + manual)

---

## 10. Delta v1.1 (2026-12-04) - Paridad visual del toggle "Catálogos" (RF-07)

Reporte del usuario: "donde dice Catálogos, el formato visual es diferente a donde dice por ejemplo Eliminaciones. cambia color." El toggle es un elemento `<button>` y las filas planas son `<a>`: el navegador resalta los botones al recibir foco (anillo azul tras el clic que persiste mientras el submenu esta abierto) y puede diferir en tipografia/fondo. El toggle debe ser visualmente INDISTINGUIBLE de una fila plana en TODOS los estados.

### RF-07 - Paridad de estados del `.submenu-toggle`

Reemplazar el bloque `.submenu-toggle` (y su `:hover`) del `<style scoped>` por:

```css
/* FE-NAV-SUBMENU RF-07: paridad exacta con .dropdown-menu .button-nav a
   + a: mismo fondo, tipografia heredada COMPLETA, mismo padding, borde
   de acento, radio y transicion. La flecha del acordeon a la derecha. */
.submenu-toggle {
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

.submenu-toggle:hover {
  background-color: var(--light-color-opposite-two);
}

/* RF-07: sin anillo de foco persistente tras el clic (el "cambia
   color": las filas planas navegan y cierran el menu, nunca muestran
   ese resaltado). Teclado: contorno visible SOLO con :focus-visible. */
.submenu-toggle:focus {
  outline: none;
}

.submenu-toggle:focus-visible {
  outline: 2px solid var(--accent, transparent);
  outline-offset: -2px;
}
```

Notas de implementacion:

- `font: inherit` cubre familia, tamano, peso y linea; `line-height: inherit` y `letter-spacing: inherit` garantizan el renderizado identico al de los enlaces (los defaults de `<button>` no siempre heredan).
- `background: transparent` (igual al fondo efectivo de un `<a>` sobre el dropdown).
- NO agregar ningun estilo persistente para el estado abierto del acordeon: la flecha rotada ya senala el estado; la fila debe verse igual que "Eliminaciones" en reposo.
- Conservar `.submenu-arrow`, `.submenu`, `.submenu-item` y el resto sin cambios.

### AC-08 (v1.1)

Given el dropdown de Administracion abierto -> la fila "Catálogos" en reposo es indistinguible de "Eliminaciones" (mismo color de texto, misma barra de acento, mismo padding y alto); al hacer hover ambas filas responden identicamente; tras hacer clic para expandir, "Catálogos" NO muestra anillo/resaltado de foco del navegador (con Tab si muestra el contorno de --accent); el submenu desplegado mantiene la paridad en tema claro/oscuro y movil.
---

## 11. Delta v1.2 (2026-12-04) - RF-07b: especificidad sobre las reglas globales de `button`

Persistio el reporte del usuario: "el Catálogos esta en otro color y no se ve bien". Causa raiz (no era el anillo de foco): `src/assets/main.css` declara estilos GLOBALES para todos los `<button>`:

```css
button { font-weight: bold; background-color: var(--dark-color-opposite-two); ... }
:root[data-theme='dark'] button { background-color: var(--dark-color-opposite-two); color: var(--text-white); }
```

La regla del tema oscuro `:root[data-theme='dark'] button` tiene especificidad **(0,2,1)**, que GANA al selector scoped del componente `.submenu-toggle[data-v-x]` **(0,2,0)**: en tema oscuro el toggle aparece con FONDO RELLENO de color (chip) mientras las filas planas (`<a>`, no afectadas por reglas de button) son transparentes. Ese es el "otro color".

### RF-07b - Elevacion de especificidad

Los cuatro selectores scoped del toggle pasan a declararse bajo `.dropdown-menu` (specificidad (0,3,0) y (0,4,0) en :hover), por encima de las reglas globales (0,2,1)/(0,3,1) en cualquier tema:

- `.submenu-toggle` -> **`.dropdown-menu .submenu-toggle`**
- `.submenu-toggle:hover` -> **`.dropdown-menu .submenu-toggle:hover`**
- `.submenu-toggle:focus` -> **`.dropdown-menu .submenu-toggle:focus`**
- `.submenu-toggle:focus-visible` -> **`.dropdown-menu .submenu-toggle:focus-visible`**

Declaraciones SIN cambios (las de RF-07: background transparent, font: inherit, line-height/letter-spacing inherit, padding 8px 16px, borde de acento 3px, outline none / :focus-visible). El atributo `class="submenu-toggle"` del template NO cambia; solo los selectores CSS.

### AC-09 (v1.2)

Given tema OSCURO activo -> la fila "Catálogos" en reposo y en hover se ve IDENTICA a "Eliminaciones" (fondo transparente, mismo texto, misma barra de acento): la regla global de button ya no la pinta. Given tema claro -> sin regresiones (la regla global base (0,0,1) ya perdia contra el scoped).

Nota: los botones de grupo del nav (`dropdown-toggle`) y el menu de usuario conservan su comportamiento previo frente a las reglas globales (aspecto preexistente aceptado; fuera de alcance).