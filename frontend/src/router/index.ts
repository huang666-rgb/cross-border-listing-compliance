import { createRouter, createWebHistory } from 'vue-router'
import { useUserStore } from '@/stores/user'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/login',
      name: 'login',
      component: () => import('../views/Login.vue'),
    },
    {
      path: '/',
      component: () => import('../views/Layout.vue'),
      redirect: '/products',
      children: [
        {
          path: 'products',
          name: 'products',
          component: () => import('../views/ProductList.vue'),
          meta: { title: '商品管理' },
        },
        {
          path: 'ai',
          name: 'ai',
          component: () => import('../views/AiStudio.vue'),
          meta: { title: 'AI 文案台' },
        },
        {
          path: 'copies',
          name: 'copies',
          component: () => import('../views/CopyList.vue'),
          meta: { title: '我的文案' },
        },
        {
          path: 'compliance',
          name: 'compliance',
          component: () => import('../views/ComplianceCheck.vue'),
          meta: { title: '合规自检' },
        },
        {
          path: 'dashboard',
          name: 'dashboard',
          component: () => import('../views/Dashboard.vue'),
          meta: { title: '数据看板' },
        },
        {
          path: 'users',
          name: 'users',
          component: () => import('../views/Users.vue'),
          meta: { title: '用户管理' },
        },
        {
          path: 'platform',
          name: 'platform',
          component: () => import('../views/Dashboard.vue'),
          meta: { title: '全平台看板' },
        },
      ],
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/login',
    },
  ],
})

router.beforeEach((to) => {
  const userStore = useUserStore()

  if (to.name === 'login') {
    return userStore.role ? { name: 'products' } : true
  }

  if (!userStore.role) {
    return { name: 'login' }
  }

  return true
})

export default router
