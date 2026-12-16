import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import './assets/main.css';
import { initI18n, loadCustomLocales } from './i18n';

initI18n();
void loadCustomLocales();

const app = createApp(App);
app.use(createPinia());
app.mount('#app');
