import { expect, test } from '@playwright/test';

function parseCurrencyDigits(raw: string): number {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

test.describe('SỢI STORE — Storefront & Portal Smoke Suite', () => {
  test('1. Storefront loads cleanly with zero uncaught page errors', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    await page.goto('/');
    await expect(page).toHaveTitle(/SỢI STORE|SOI STORE/i);
    await expect(page.getByRole('banner')).toBeVisible();
    await expect(page.getByRole('main')).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test('2. Language (VI | EN) and Currency (VND | USD) switching work seamlessly', async ({ page }) => {
    await page.goto('/');

    const enButton = page.getByRole('button', { name: 'EN', exact: true }).first();
    const viButton = page.getByRole('button', { name: 'VI', exact: true }).first();
    await expect(enButton).toBeVisible();
    await enButton.click();
    await expect(enButton).toHaveAttribute('aria-pressed', 'true');

    const usdButton = page.getByRole('button', { name: 'USD', exact: true }).first();
    const vndButton = page.getByRole('button', { name: 'VND', exact: true }).first();
    await expect(usdButton).toBeVisible();
    await usdButton.click();
    await expect(usdButton).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('body')).toContainText('$');

    await vndButton.click();
    await expect(vndButton).toHaveAttribute('aria-pressed', 'true');

    await viButton.click();
    await expect(viButton).toHaveAttribute('aria-pressed', 'true');
  });

  test('3. Storefront Dark/Light mode toggle updates document root class', async ({ page }) => {
    await page.goto('/');

    const themeToggle = page.getByTestId('storefront-theme-toggle').first();
    await expect(themeToggle).toBeVisible();

    const initialDark = await page.evaluate(() =>
      document.documentElement.classList.contains('dark'),
    );

    await themeToggle.click();
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.classList.contains('dark')),
      )
      .toBe(!initialDark);

    await themeToggle.click();
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.classList.contains('dark')),
      )
      .toBe(initialDark);
  });

  test('4. PDP open, Add to Cart, and Cart Drawer subtotal/total math', async ({ page }) => {
    await page.goto('/?demo=1');

    // Open first product card into PDP
    const firstProductButton = page
      .locator('main article button, main [role="button"]')
      .filter({ hasText: /₫|\$|VND|Áo|Tee|Shirt/i })
      .first();
    await expect(firstProductButton).toBeVisible();
    await firstProductButton.click();

    await expect(page.getByTestId('pdp-description')).toBeVisible();

    const addToCartBtn = page
      .getByRole('button', { name: /Thêm vào giỏ|Add to Bag|Add to Cart/i })
      .first();
    await expect(addToCartBtn).toBeVisible();
    await addToCartBtn.click();

    // Open Cart Drawer if not opened automatically
    const subtotalEl = page.getByTestId('cart-subtotal');
    if (!(await subtotalEl.isVisible().catch(() => false))) {
      const cartBtn = page
        .getByRole('button', { name: /Giỏ hàng|Cart|Bag/i })
        .first();
      await cartBtn.click();
    }

    await expect(subtotalEl).toBeVisible();
    const totalEl = page.getByTestId('cart-total');
    await expect(totalEl).toBeVisible();

    const initialSubtotalText = (await subtotalEl.textContent()) || '';
    const initialSubtotalValue = parseCurrencyDigits(initialSubtotalText);
    expect(initialSubtotalValue).toBeGreaterThan(0);

    // Increment quantity and verify subtotal increases
    const increaseQtyBtn = page
      .getByRole('button', { name: /Tăng số lượng|Increase quantity|\+/i })
      .first();
    if (await increaseQtyBtn.isVisible().catch(() => false)) {
      await increaseQtyBtn.click();
      await expect
        .poll(async () => parseCurrencyDigits((await subtotalEl.textContent()) || ''))
        .toBeGreaterThan(initialSubtotalValue);
    }
  });

  test('5. /tra-cuu order tracking page renders lookup form and validates input', async ({ page }) => {
    await page.goto('/tra-cuu');

    await expect(page.getByRole('heading').first()).toBeVisible();
    const orderCodeInput = page.locator('input').first();
    await expect(orderCodeInput).toBeVisible();

    const submitBtn = page
      .getByRole('button', { name: /Tra cứu|Track|Kiểm tra/i })
      .first();
    await expect(submitBtn).toBeVisible();
    await submitBtn.click();

    // Should render user-friendly validation feedback instead of crashing
    await expect(page.locator('main')).toContainText(/SOI-|mã đơn|order code/i);
  });

  test('6. ?demo=1 interactive portal mode renders demo banner and switches portals', async ({ page }) => {
    await page.goto('/?demo=1');

    const demoBanner = page.getByRole('region', {
      name: /Demo/i,
    });
    await expect(demoBanner).toBeVisible();

    const adminDemoLink = demoBanner.getByRole('link', { name: /^Admin$/i });
    await expect(adminDemoLink).toBeVisible();
    await adminDemoLink.click();

    await expect(page).toHaveURL(/\/admin/);
    await expect(demoBanner).toBeVisible();
  });
});
