# Zenith Fit · Continuación

El repositorio contiene el frontend de demostración con cuenta y dispositivo simulados. Cada revisión se guarda por pantalla. Los cambios se pueden consultar con `git log --oneline`.

## Revisión terminada el 16 de diciembre de 2026

- [x] Entreno móvil. La botonera completa cabe a 320 px y sigue accesible durante el descanso. Prueba táctil en `qa/mobile.mjs`.
- [x] Verificación táctil por pantalla. Las 21 comprobaciones de `npm run test:mobile` pasaron en Chrome emulando 320 × 667. El registro conserva un borrador al recargar el HTML autónomo.
- [x] Las 13 secciones y el anexo se trazan en [Cobertura.md](Cobertura.md). Galería verificada con 226 capturas de 67 vistas y estados, con cinco resoluciones para las pantallas principales.

## Revisión del 17 de diciembre de 2026

- [x] Biblioteca, selector y ficha. Fondos integrados y nuevo encuadre para las ilustraciones con márgenes grandes. Verificación en claro y oscuro con `node qa/artwork.mjs` a 320, 390 y 1440 px. Para nuevas ilustraciones anchas conviene comprobar ambas fases antes de ampliar el encuadre.
- [x] Rutinas y biblioteca. Se puede marcar un favorito desde el selector y recorrer los 419 ejercicios sin pulsar un botón de carga. Revisados el marcador de la ficha y las acciones del editor en móvil.
- [x] Vista interactiva de prueba en `/qa/movil.html` con `npm run dev`. Verificados el editor de ejemplo y el selector al crear una rutina, con anchos de ventana de 320, 390, 810 y 1440 px en Chrome. Las pruebas en móviles físicos siguen pendientes.

## Qué revisar a continuación

La prioridad sigue siendo Entreno en móvil. En la prueba física conviene abrir el perfil → Ver cuenta de ejemplo → Inicio → Empezar sesión, escribir 82,5 kg, pasar a repeticiones y esfuerzo, confirmar, ajustar el descanso y avanzar con una mano. Bloquear el teléfono con una reducción incompleta y volver a abrir. El borrador debe conservarse, el aviso debe identificar el campo incompleto y los controles deben quedar por encima del teclado y del área segura.

El commit `b40cafc` conserva la implementación inicial. La revisión de Entreno empieza en `14123f9`. Cada pantalla tiene después su propia comprobación en Git. Las correcciones de foco en cardio y etiquetas del editor quedaron en `f47f418` y `af3f07a`.

## Validación que requiere otro entorno

- [ ] Revisar con un profesional las posturas generadas por IA antes de utilizarlas para instrucción técnica. Sustituir las cuatro referencias compartidas por dibujos específicos si se desea representar cada tipo de agarre y máquina.
- [ ] Contrastar los umbrales recreativos con varias semanas de datos de uso. La escala elegida se puede ajustar en `src/stat-logic.ts`.

- [ ] Comprobar el teclado numérico, el área segura, el uso con una mano y la reanudación tras bloquear el teléfono en iOS Safari y Android Chrome físicos.
- [ ] Recorrer la app con VoiceOver y TalkBack. La revisión automática no cubre la experiencia con lector.
- [ ] Contrastar los formatos de importación con ficheros anonimizados de una instalación existente. Las pruebas usan datos creados para la demo.
- [ ] Para una futura integración autorizada, repetir los casos de la sección 13 con dos dispositivos y cuentas de prueba reales. Google, permisos MCP, notificaciones, biometría, Strava y almacenamiento remoto están simulados. No activar servicios de producción como parte de esta entrega.
