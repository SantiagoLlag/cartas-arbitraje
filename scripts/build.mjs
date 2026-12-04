// Arma public/index.html a partir del panel. El panel se publica tal cual en
// claude.ai; para Vercel solo se le agrega la envoltura del documento y el puente.
import fs from 'node:fs';
const panel = fs.readFileSync(new URL('../panel/cartas-arbitraje.html', import.meta.url), 'utf8');
const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<style>html,body{margin:0;min-height:100vh}[hidden]{display:none!important}</style>
<script src="/shim.js"></script>
${panel}`;
fs.mkdirSync(new URL('../public/', import.meta.url), { recursive: true });
fs.writeFileSync(new URL('../public/index.html', import.meta.url), html);
console.log('public/index.html listo (' + Math.round(html.length / 1024) + ' KB)');
