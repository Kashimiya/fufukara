import './compat.js';
import { mount } from 'svelte';
import App from './App.svelte';
import './styles.css';

const target = document.querySelector<HTMLElement>('#app')!;
mount(App, { target });
