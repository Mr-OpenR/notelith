// SPDX-License-Identifier: MIT
import { mount } from 'svelte';
import 'katex/dist/katex.min.css';
import './styles/app.css';
import App from './ui/App.svelte';

const app = mount(App, { target: document.getElementById('app')! });

export default app;
