import { test, expect } from '@playwright/test';

const EMULATOR_URL = 'http://127.0.0.1:9099';
const PROJECT_ID = 'zenithfit-gym';

// Limpia los usuarios del emulador antes de cada test para partir de estado fresco
test.beforeEach(async () => {
  await fetch(`${EMULATOR_URL}/emulator/v1/projects/${PROJECT_ID}/accounts`, {
    method: 'DELETE',
  }).catch(() => {});
});

test.describe('ZenithFit — Autenticación y acceso a zona privada', () => {
  test('la home muestra el título correcto y la vista de Auth cuando no hay sesión activa', async ({ page }) => {
    await page.goto('/');

    // Comprobar que el título del documento es correcto
    await expect(page).toHaveTitle('ZENITHFIT | PRESCISION TRACKING');

    // Sin sesión, la pantalla de autenticación debe ser visible
    await expect(page.getByText('Acceder con Google')).toBeVisible();

    // El dashboard (zona privada) NO debe renderizarse sin autenticación
    await expect(page.getByText('Listo para entrenar', { exact: false })).not.toBeVisible();
  });

  test('el usuario puede registrarse e iniciar sesión mediante Google (emulador Firebase)', async ({ page }) => {
    await page.goto('/');

    // Verificar que la pantalla de login está activa antes de empezar
    await expect(page.getByText('Acceder con Google')).toBeVisible();

    // Hacer clic en el botón de acceso y capturar el popup que abre el emulador de Firebase Auth
    const popupPromise = page.waitForEvent('popup');
    await page.getByText('Acceder con Google').click();
    const popup = await popupPromise;

    await popup.waitForLoadState('domcontentloaded');

    // El Firebase Auth Emulator muestra un formulario en el popup para simular el OAuth de Google.
    // Rellenamos el email del usuario de prueba y enviamos el formulario.
    await popup.locator('input[type="email"]').fill('testuser@zenithfit.com');
    await popup.locator('button[type="submit"]').click();

    // Esperar a que el popup cierre tras la autenticación exitosa
    await popup.waitForEvent('close', { timeout: 10000 }).catch(() => {});

    // Tras el login, el dashboard (zona privada) debe ser visible
    await expect(
      page.getByText('Listo para entrenar', { exact: false })
    ).toBeVisible({ timeout: 10000 });

    // La pantalla de login ya no debe estar presente
    await expect(page.getByText('Acceder con Google')).not.toBeVisible();
  });
});
