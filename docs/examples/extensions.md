# Extension examples

These examples are framework-agnostic and can be passed to `extensions` or `toolbar.items` in `createEditKit()`.

## Custom command and shortcut

```ts
import { Extension } from '@editkit/core';

class InsertGreeting extends Extension {
  get name() { return 'insert-greeting'; }

  defineCommands() {
    return {
      insertGreeting: (editor) => {
        editor.insertHTML('<p>Hello from my extension</p>');
      },
    };
  }

  defineKeyboardShortcuts() {
    return {
      'Mod-Shift-G': (editor) => {
        (editor.commands as any).insertGreeting();
        return true;
      },
    };
  }
}
```

Keep extension-generated HTML inside the editor insertion APIs so the configured sanitizer remains in control.

## Custom toolbar item

```ts
const toolbar = {
  items: [{
    id: 'greeting',
    label: 'Greeting',
    tooltip: 'Insert a greeting',
    group: 'custom',
    onClick: (editor) => (editor.commands as any).insertGreeting(),
    isDisabled: (editor) => !editor.isEditable,
  }],
};
```

## Slash command

```ts
class CalloutCommand extends Extension {
  get name() { return 'callout-command'; }

  defineSlashCommands() {
    return [{
      id: 'callout',
      label: 'Callout',
      category: 'Blocks',
      keywords: ['notice', 'alert'],
      run: (editor) => editor.commands.insertPanel('info'),
    }];
  }
}
```

Register the extension once, then enable the relevant toolbar/slash feature. Extensions are destroyed with the editor and should release any external listeners in `onDestroy()`.
