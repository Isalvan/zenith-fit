import { demoData, expect, openDemo, test } from './fixtures'

test('ZENITH-CREATINA-3 y 5 se activa, se marca desde la portada y queda en el registro', async ({ page }) => {
  await openDemo(page, 'alerts')
  await page.getByLabel('Recordatorio de creatina').check()
  await expect(page.getByLabel('Primer aviso')).toHaveValue('10:00')
  await expect(page.getByLabel('Si no la has marcado, otro a las')).toHaveValue('23:00')
  await page.getByRole('button', { name: 'Guardar avisos' }).click()
  await openDemo(page, 'home')
  await page.getByRole('button', { name: 'Tomada', exact: true }).click()
  await expect(page.getByText(/Tomada hoy a las/)).toBeVisible()
  expect((await demoData(page)).data.creatine).toHaveLength(1)
  await page.getByRole('button', { name: /Creatina/ }).click()
  await expect(page.getByRole('dialog', { name: 'Registro de creatina' }).getByText(/Tomada ·/)).toBeVisible()
})
