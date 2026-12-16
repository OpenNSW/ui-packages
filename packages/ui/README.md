# @opennsw/ui

Shared components and design tokens for OpenNSW portals, built on [Radix Themes](https://www.radix-ui.com/themes) and styled with [Tailwind CSS](https://tailwindcss.com/) v4. The tokens paint from Radix's colour scales, so a deployment's theme, set with [`@opennsw/theme`](https://github.com/OpenNSW/ui-packages/tree/main/packages/theme), carries through to every component.

> Versions before 0.2.0 were an unrelated early prototype (JSON Forms renderers, now [`@opennsw/jsonforms-renderers`](https://github.com/OpenNSW/ui-packages/tree/main/packages/jsonforms-renderers)) and share no API with this package.

## Install

```sh
pnpm add @opennsw/ui @opennsw/theme @radix-ui/themes @radix-ui/react-icons react-router-dom tailwindcss @fontsource-variable/inter
```

Peer dependencies: `react` and `react-dom` `^19.0.0`, `@radix-ui/themes` `^3.3.0`, `@radix-ui/react-icons` `^1.3.2`, `react-router-dom` `^7.0.0` (for `Breadcrumb` and `LinkRow`) and `tailwindcss` `^4.0.0`.

## Set up

Import Radix's styles from the app's entry (`import '@radix-ui/themes/styles.css'`), and the tokens after Tailwind in its main stylesheet:

```css
@import 'tailwindcss';
@import '@opennsw/ui/theme.css';
@import '@fontsource-variable/inter';
```

`theme.css`:

- defines the tokens as Tailwind theme variables: `primary`, `success`, `warning`, `error` and `info` (each with `-subtle` and `-strong`), `app-bg`, `app-surface`, `foreground`, `border`, form-field colours, shadows, radii and animations. Tailwind's own palette is switched off, so a colour utility has to use one of them (`bg-primary`, `text-foreground-muted`).
- tells Tailwind to scan this package (`@source`), so the classes its components use are generated.
- makes `dark:` follow the `dark` class on `<html>`, which `@opennsw/theme`'s `applyAppearance` sets.
- names Inter Variable as the sans font; the app loads it (`@fontsource-variable/inter` above).

Wrap the app in a Radix `<Theme>` with `@opennsw/theme`'s `THEME_ROOT_PROPS`, and apply the deployment's theme. Without one, the accent is Radix's indigo.

```tsx
import { Theme } from '@radix-ui/themes'
import { THEME_ROOT_PROPS, applyTheme } from '@opennsw/theme'
import { PageHeader, Surface } from '@opennsw/ui'

applyTheme({ accent: 'teal' })

export const Root = () => (
  <Theme {...THEME_ROOT_PROPS} radius="large">
    <PageHeader title="Consignments" />
    <Surface className="p-6">…</Surface>
  </Theme>
)
```

## What's in it

- **Layout and pages:** `PageHeader`, `Breadcrumb`, `Surface`, `PageState` (loading, empty and error states), `LoadingOverlay`, `ErrorBoundary`.
- **Data:** `Table`, `PaginationControl`, `LinkRow` / `RowLink`, `StatusBadge`, `CountBadge`, `CodeBlock`, `CopyableId`, `CopyButton`, `RefreshButton`.
- **Forms and actions:** `LookupForm`, `ConfirmDialog` with `useConfirm`, which holds whether the dialog is open and what it asks about.
- **Messages:** `Banner`.

### Labels

The few words the components show themselves (Copied, Try Again, Previous, Next, …) are English by default. To translate them, pass your own `UiLabels` once:

```tsx
import { UiLabelsProvider, defaultUiLabels } from '@opennsw/ui'

export const Root = () => (
  <UiLabelsProvider labels={{ ...defaultUiLabels, tryAgain: 'Réessayer' }}>
    <App />
  </UiLabelsProvider>
)
```

## Links

- [Source and issues](https://github.com/OpenNSW/ui-packages)
- [Release notes](https://github.com/OpenNSW/ui-packages/releases?q=ui)

## License

[Apache-2.0](https://github.com/OpenNSW/ui-packages/blob/main/LICENSE)
