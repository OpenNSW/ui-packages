# @opennsw/theme

Theming for OpenNSW portals built on [Radix Themes](https://www.radix-ui.com/themes): it paints a deployment's colours into Radix's CSS variables, and switches the document between light and dark, following the OS when the user asks it to.

## Install

```sh
pnpm add @opennsw/theme
```

It has no runtime dependencies. It writes the CSS variables [`@radix-ui/themes`](https://www.npmjs.com/package/@radix-ui/themes) `^3.0.0` reads, an optional peer dependency.

## Use

Every Radix `<Theme>` root, the app's and any you add yourself, must get `THEME_ROOT_PROPS`. They keep Radix from repainting the theme's grays and make the root follow the document's appearance.

```tsx
import { Theme } from '@radix-ui/themes'
import { THEME_ROOT_PROPS, applyAppearance, applyTheme, resolveAppearance, watchSystemAppearance } from '@opennsw/theme'

applyTheme({
  accent: 'indigo',
  gray: 'slate',
  colors: { 'accent-9': '#1f3a93' },
  dark: { colors: { 'accent-9': '#6b8cff' } },
})

applyAppearance(resolveAppearance('system'))
const stopWatching = watchSystemAppearance(applyAppearance)

export const Root = () => (
  <Theme {...THEME_ROOT_PROPS}>
    <App />
  </Theme>
)
```

### Theme

`applyTheme(config)` replaces whatever theme the document had. A `ThemeConfig` has:

- `accent`: a Radix scale from `ACCENT_SCALES` that every `--accent-*` step points at.
- `gray`: a Radix scale from `GRAY_SCALES` that every `--gray-*` step points at.
- `colors`: CSS variables by name, without the leading dashes (`accent-9`, `gray-a3`, `red-11`), each set to the value given. `isThemeVariable(name)` says whether a name is one of them. Values aren't checked: one that isn't a colour leaves its step unset.
- `dark`: the same three for the dark appearance. `accent` and `gray` default to the light ones; the light `colors` don't carry over.

An empty config leaves Radix's own scales. `themeVariables(config, appearance)` returns the variables one appearance sets without touching the document.

### Appearance

`applyAppearance('light' | 'dark')` toggles the `dark` class and sets `color-scheme` on `<html>`, which Radix's dark scales, the theme's dark colours and class-based dark styles (such as Tailwind's `dark:` variant) follow.

- `APPEARANCE_SETTINGS` and `isAppearanceSetting(value)`: what a user can choose, `light`, `dark` or `system`, for example to check a stored preference.
- `resolveAppearance(setting)`: the appearance a setting means now.
- `systemAppearance()`: the OS's appearance, light when it can't say.
- `watchSystemAppearance(onChange)`: calls `onChange` when the OS switches, and returns the function that stops watching.

Each function takes the `document` or `window` to work on as an optional last argument, for tests and iframes.

## Links

- [Source and issues](https://github.com/OpenNSW/ui-packages)
- [Release notes](https://github.com/OpenNSW/ui-packages/releases?q=theme)

## License

[Apache-2.0](https://github.com/OpenNSW/ui-packages/blob/main/LICENSE)
