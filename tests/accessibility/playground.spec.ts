import { test, expect } from '@playwright/test';
import { checkA11y, injectAxe } from 'axe-playwright';

test('playground editor has no critical accessibility violations', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[contenteditable="true"]')).toBeVisible();
  await expect(page.getByRole('toolbar', { name: 'Editor formatting toolbar' })).toBeVisible();
  await injectAxe(page);

  await checkA11y(page, { include: [['.editkit-toolbar'], ['.editkit-content']] }, {
    axeOptions: { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] } },
    includedImpacts: ['critical', 'serious'],
  });
});

test('playground toolbar exposes keyboard-accessible menu state', async ({ page }) => {
  await page.goto('/');
  const trigger = page.locator('.editkit-tb-dropdown-wrap > button').first();
  await trigger.focus();
  await trigger.press('ArrowDown');

  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  const menuId = await trigger.getAttribute('aria-controls');
  expect(menuId).toBeTruthy();
  await expect(page.locator(`#${menuId}`)).toHaveAttribute('role', 'menu');
});
