# Framework integration examples

All examples use the framework-specific entry point and mount only in a browser lifecycle.

## React

```tsx
'use client';
import { useState } from 'react';
import { EditKitEditor } from 'editkit-text-editor/react';
import 'editkit-text-editor/styles';

export function ArticleEditor() {
  const [value, setValue] = useState('<p>Draft</p>');
  return <EditKitEditor value={value} onChange={setValue} />;
}
```

## Next.js App Router

Keep the editor component in a `'use client'` module. Import `EditKitContent` from `editkit-text-editor/react/viewer` for a server-rendered read-only document and load `editkit-text-editor/content.css` for saved content.

## Vue 3

```vue
<script setup lang="ts">
import { ref } from 'vue';
import { EditKitEditor } from 'editkit-text-editor/vue';
import 'editkit-text-editor/styles';

const value = ref('<p>Draft</p>');
</script>

<template>
  <EditKitEditor v-model="value" />
</template>
```

During IME composition, keep the controlled value stable until the integration emits the committed update.

## Nuxt

Wrap the editor in `<ClientOnly>` or a client-only component. Do not access `window`, `document`, or create an editor instance from a server plugin.

## Svelte

```svelte
<script lang="ts">
  import { editkit } from 'editkit-text-editor/svelte';
  import 'editkit-text-editor/styles';

  let value = '<p>Draft</p>';
</script>

<div use:editkit={{ value, onUpdate: (editor) => value = editor.getHTML() }} />
```

Destroy the action/component with the page lifecycle so listeners and floating menus are removed.

## Angular and vanilla browser APIs

Angular can use `createEditKit({ element: host.nativeElement })` from `ngAfterViewInit`; call the returned `destroy()` method in `ngOnDestroy`. The same factory works in Laravel Blade/Vite and other browser-hosted applications.
