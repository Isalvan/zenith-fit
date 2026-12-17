# Sistema visual de Zenith Fit

## Criterio

Se exploraron una bitácora monocroma, una interfaz oscura de instrumentos y una dirección editorial con fotografía deportiva. La tercera permite identificar la sesión prevista al entrar y reservar las superficies claras para campos, tablas y gráficos. El modo de registro reduce el protagonismo de la fotografía y mantiene una banda oscura con las cifras que se consultan entre series.

Los dos objetos centrales son la rutina y la sesión. La primera sirve para programar objetivos. La segunda contiene lo que se hizo. El borrador conserva su propia copia de los ejercicios y los cambios de material durante un entrenamiento no reescriben la rutina.

## Referencias

- [Hevy, registro de ejercicios](https://www.hevyapp.com/features/track-workouts/) y [descansos](https://www.hevyapp.com/features/workout-rest-timer/) orientaron la consulta de series anteriores en contexto y los ajustes de quince segundos.
- [Strong](https://www.strong.app/) sirvió de referencia para separar la captura de datos de la lectura de marcas y máximos.
- [Runna](https://www.runna.com/) sirvió de referencia para organizar la decisión diaria en torno al plan y los días disponibles.

## Fundamentos

| Elemento | Definición y uso |
|---|---|
| Identidad | Símbolo Z construido con tres trazos inclinados. El logotipo usa Barlow Condensed en peso 800. |
| Titulación | Barlow Condensed 700 y 800 en encabezados e indicadores, Anton en el nombre de la rutina destacada. |
| Lectura | DM Sans variable con cifras tabulares. Se mantiene una altura de entrada de 46 px y texto de 16 px en los campos básicos. |
| Superficies | Fondo cálido `#F6F6F4`, papel blanco y divisores `#DEDEDB`. Los grupos siguen una jerarquía de título, dato y acción. |
| Contraste | Tinta `#191A1C`, texto secundario `#65676A`, acento `#FF552E`, aviso `#C43416` y confirmación `#237658`. Los indicadores se acompañan de texto, números o símbolos. |
| Espacio | Separaciones de 8, 12, 16, 20 y 24 px. Ancho de lectura máximo de 1220 px. Formularios independientes con máximo de 820 px. |
| Controles | Acción principal naranja con texto oscuro. Botón blanco para acciones secundarias, rojo para confirmaciones destructivas. Diálogo nativo con gestión de foco y cierre mediante Escape. |
| Movimiento | Entrada corta, transición de barras de progreso y temporización real del contador. Se respeta la preferencia del sistema para reducir el movimiento. |

## Adaptación

Hasta 800 px la navegación habitual se sitúa junto al pulgar y respeta el área segura. Al registrar se retira para ganar espacio para las series. En móvil se puede saltar entre ejercicios pulsando el indicador de posición. En escritorio se mantiene el índice lateral. Los objetivos se muestran como referencias, y la tabla permite avanzar con Intro. Por debajo de 371 px se reúne el rendimiento previo al pie de las series para preservar el tamaño de los campos.

## Cambios tras la primera revisión

- Se adelantó la tabla de series y se compactó la cabecera. La primera versión situaba la serie inicial fuera del primer encuadre móvil.
- Se movió la actividad aeróbica reciente debajo del formulario de registro móvil.
- Se retiró el pie fijo del editor en móvil, se corrigieron etiquetas de lectores de pantalla y se revisó el contraste de indicadores secundarios.
- Se redujo la longitud de las novedades iniciales calculando el estado visto de una visita anterior. El resumen mensual combina fotografías con cifras por etapa.
- A 320 px la acción Siguiente se mantiene en la misma fila que Añadir serie. Al confirmar con un toque, el registro deja espacio al temporizador y evita abrir el teclado en mitad del descanso.
- El primer campo incorrecto de cardio recibe el foco junto con su explicación. El editor móvil conserva los nombres de las tres métricas aunque sus campos estén rellenos.
- El explorador de capturas separa pantallas principales y estados secundarios. Las dimensiones son píxeles CSS con escala de captura 1.

## Cambios de la segunda revisión

La navegación superior se centra en el área útil entre 801 y 2560 px. La opción activa se reconoce por contraste. En el teléfono se mantiene el menú inferior. El avatar abre Apariencia y el acceso al ejemplo independiente. La primera visita muestra la creación de rutinas. Las pestañas de favoritos y recientes evitan recorrer el catálogo al entrenar. Las ilustraciones mantienen el mismo personaje en todas las posturas. Los logros usan medallas facetadas con cuatro acabados. El árbol conecta tres ramas con la cima y permite consultar cada requisito sin desplegar la lista completa.
