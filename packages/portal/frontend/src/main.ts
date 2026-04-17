import { createApp } from 'vue';
import { createPinia } from 'pinia';
import { createRouter, createWebHistory } from 'vue-router';
import App from './App.vue';
import HomeView from './views/HomeView.vue';
import WorkspaceView from './views/WorkspaceView.vue';

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: HomeView },
    { path: '/workspace', component: WorkspaceView },
    { path: '/workspace/:toolId', component: WorkspaceView },
  ],
});

const app = createApp(App);
app.use(createPinia());
app.use(router);
app.mount('#app');
