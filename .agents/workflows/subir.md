---
description: Publicar cambios de Zenith Fit mediante una rama y un pull request
---

# Flujo de publicación

Este procedimiento es una ayuda operativa. No debe saltarse controles del repositorio ni interpretar resultados automáticos como una garantía de seguridad.

## 1. Resolver el contexto

- Confirmar repositorio, rama y cambios incluidos.
- No mezclar trabajo ajeno o archivos no relacionados.
- Publicar desde una rama; no forzar `main`.

## 2. Comprobar secretos

Revisar el diff y el historial nuevo buscando tokens, cuentas de servicio, `.env`, claves PEM, credenciales cloud y datos personales. No imprimir el valor completo de un hallazgo.

Si aparece un secreto real:

1. Detener commit y despliegue.
2. Revocarlo y rotarlo.
3. Sustituirlo por configuración segura.
4. Evaluar historial, clones y logs.

Ignorar el archivo en Git no sustituye la rotación.

## 3. Validar

```bash
npm ci
npm run lint
npm run build
```

Ejecutar también las pruebas específicas del cambio. Para reglas y datos, utilizar Firebase Emulator Suite cuando esté disponible.

## 4. Commit y PR

- Agrupar cambios por propósito.
- Utilizar mensajes descriptivos.
- Subir la rama sin force-push destructivo.
- Abrir un PR con problema, solución, riesgos, pruebas, migración y rollback.
- No fusionar con checks fallidos o revisión pendiente.

## 5. Despliegue

El PR no autoriza automáticamente un despliegue. Seguir [`../../docs/DEPLOYMENT.md`](../../docs/DEPLOYMENT.md), confirmar proyecto Firebase y verificar el commit desplegado.

## Informe

Comunicar rama, commits, validaciones realizadas, resultados, limitaciones y URL del PR. Evitar frases absolutas como “sin vulnerabilidades”; utilizar “no se detectaron hallazgos en las comprobaciones ejecutadas”.
