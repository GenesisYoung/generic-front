<template>
  <component :is="dashboardData" />
</template>

<script setup lang="ts">
import http from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import PMCDashboard from '@/views/virtulization/pmc/PmcDashboard.vue'
import PurchaseDashboard from '@/views/virtulization/purchase/PurchaseDashboard.vue'
import GmDashboard from './GmDashboard.vue'

/** Permission that shows the general manager dashboard on the home page (root always has it). */
const GM_DASHBOARD = 'menu.gmDashboard'

const authStore = useAuthStore()
const userId = authStore.identity?.id
let dashboardData: any = null
if (authStore.can(GM_DASHBOARD)) {
  dashboardData = GmDashboard
} else {
  await http.get(`/users/${userId}/dashboard`).then((response) => {
    if (response.data === 101) {
      dashboardData = PMCDashboard
    } else if (response.data === 100) {
      dashboardData = PurchaseDashboard
    } else if (response.data === 9) {
      dashboardData = 'GMODashboard'
    }
  })
}
</script>
