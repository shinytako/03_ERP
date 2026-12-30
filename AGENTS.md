<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Versiones, ramas y GitHub

El producto usa semver. `main` es la version autorizada. El remoto es `https://github.com/shinytako/03_ERP`.

- No trabajar, commitear ni pushear en `main`.
- Cada entrega nace en una rama `vX.Y.Z` desde `main` actualizado.
- Un PR autorizado a `main` sube la version una sola vez. Dentro de la rama puede haber varios commits.
- PATCH (`1.0.1`): correccion o ajuste interno sin funcion nueva.
- MINOR (`1.1.0`): funcion nueva compatible.
- MAJOR (`2.0.0`): cambio que rompe datos, permisos, API o un flujo ya usable.
- En la rama, `package.json` lleva ya la version de esa entrega.
- Abrir el PR hacia `main` y esperar. Fusionar solo si Luis lo autoriza de forma explicita, por ejemplo: `autorizo el merge de v1.1.0`.
- Tras el merge, crear el tag `vX.Y.Z` y el GitHub Release.
- No crear archivos `.md` nuevos. El historial de cada entrega vive en el PR, el tag y el Release.
- Los `docs/*.md` existentes son el contrato de `1.0.0`. No reescribirlos salvo que Luis lo pida.
