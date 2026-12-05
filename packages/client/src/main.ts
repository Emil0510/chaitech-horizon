import './style.css';
import { App } from './app';
import { GameScene } from './render/scene';
import { createScreens } from './screens';
import { onNetStatus } from './net/socket';

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLElement;
const netBadge = document.getElementById('net-status') as HTMLElement;

const scene = new GameScene(canvas);
// Render one frame so the menu has a backdrop.
scene.renderer.render(scene.scene, scene.camera);

const app = new App(ui, createScreens(scene));
app.go('landing');

onNetStatus((s) => {
  netBadge.textContent = s === 'online' ? 'server: online' : s === 'offline' ? 'server: offline' : 'connecting…';
  netBadge.dataset.status = s;
});
