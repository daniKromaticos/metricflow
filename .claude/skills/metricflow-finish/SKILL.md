---
name: metricflow-finish
description: Cierra la tarea actual en MetricFlow. Gate de calidad, commit, push y PR a dev (solo si se pide). Úsala cuando el usuario diga "cierra", "termina", "commitea" o "sube".
argument-hint: "[título opcional] [--pr para abrir PR a dev]"
---

Cierre de una tarea. Input: `$ARGUMENTS`

1. **Qué entra.** `git status` + `git diff --stat`. Si hay archivos ajenos a la tarea, avisa y déjalos fuera. **Nunca** se incluyen `.env*`.
2. **Gate.** Lanza `gate-runner`. **STOP si está en rojo.**
3. **Rama.** Debe ser de trabajo. Si estás en `main` o `dev`, crea la rama de trabajo antes de commitear.
4. **Commit.** `tipo(scope): descripción` en español. Si el diff mezcla cosas independientes, propón dividirlo. Pie:
   `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
5. **Push.** `git push -u origin <rama>`.
6. **PR**, solo si se pidió: `gh pr create --base dev`. El cuerpo incluye qué cambió, cómo se probó, las tareas `T-xx`, los contratos tocados y la URL del preview de Vercel. Termina con:
   `🤖 Generated with [Claude Code](https://claude.com/claude-code)`
7. **Memoria.** `scribe` marca las tareas `HECHA` y añade una línea a `BITACORA.md` con la rama, los commits y el PR.

Reglas: nunca `--no-verify`, nunca force push, nunca commitear con el gate en rojo.
