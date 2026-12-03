<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import {
  createUser,
  fetchUsers,
  type PlatformUser,
  type CreateUserPayload,
} from '@/api/users'

const users = ref<PlatformUser[]>([])
const loading = ref(false)

// 微信号规则：字母开头，6-20 位字母/数字/下划线/减号
const usernamePattern = /^[A-Za-z][A-Za-z0-9_-]{5,19}$/
// 密码规则（对齐抖音）：8-20 位，同时含字母和数字
const passwordPattern = /^(?=.*[A-Za-z])(?=.*\d)[\x21-\x7e]{8,20}$/

const dialogVisible = ref(false)
const submitLoading = ref(false)
const form = reactive<CreateUserPayload>({
  username: '',
  displayName: '',
  role: 'seller',
  password: '',
})

function resetForm() {
  form.username = ''
  form.displayName = ''
  form.role = 'seller'
  form.password = ''
}

function openCreate() {
  resetForm()
  dialogVisible.value = true
}

function formatDate(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '-'
  const pad = (item: number) => String(item).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

async function loadUsers() {
  loading.value = true
  try {
    users.value = await fetchUsers()
  } catch {
    ElMessage.error('用户列表读取失败，请确认后端已启动')
  } finally {
    loading.value = false
  }
}

onMounted(loadUsers)

async function handleCreate() {
  const username = form.username.trim()
  if (!usernamePattern.test(username)) {
    ElMessage.warning('账号需以字母开头，6-20 位字母/数字/下划线/减号')
    return
  }
  if (!form.displayName.trim()) {
    ElMessage.warning('请输入姓名')
    return
  }
  if (!passwordPattern.test(form.password)) {
    ElMessage.warning('密码需 8-20 位，且同时包含字母和数字')
    return
  }

  submitLoading.value = true
  try {
    const created = await createUser({
      username,
      displayName: form.displayName.trim(),
      role: form.role,
      password: form.password,
    })
    ElMessage.success(`账号 ${created.username} 创建成功`)
    dialogVisible.value = false
    await loadUsers()
  } catch (error) {
    const message =
      (error as { response?: { data?: { message?: string } } })?.response?.data
        ?.message ?? '创建失败，请稍后重试'
    ElMessage.error(message)
  } finally {
    submitLoading.value = false
  }
}
</script>

<template>
  <div>
    <div class="page-header">
      <h2 class="page-title">用户管理</h2>
      <span class="page-count">共 {{ users.length }} 个账号</span>
      <el-button
        class="add-btn"
        type="primary"
        :icon="Plus"
        @click="openCreate"
      >新增账号</el-button>
    </div>

    <el-card shadow="never" :body-style="{ padding: '0' }">
      <el-table :data="users" v-loading="loading" style="width: 100%">
        <el-table-column prop="username" label="用户名" min-width="160" />
        <el-table-column prop="displayName" label="姓名" min-width="120" />
        <el-table-column label="角色" width="110">
          <template #default="{ row }">
            <el-tag :type="row.role === 'admin' ? 'warning' : 'info'" effect="light">
              {{ row.role === 'admin' ? '管理员' : '卖家' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="110">
          <template #default="{ row }">
            <el-tag :type="row.status === 'normal' ? 'success' : 'danger'" effect="light">
              {{ row.status === 'normal' ? '正常' : '已禁用' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="注册时间" width="140">
          <template #default="{ row }">{{ formatDate(row.createdAt) }}</template>
        </el-table-column>
      </el-table>
    </el-card>

    <el-dialog
      v-model="dialogVisible"
      title="新增账号"
      width="440px"
      :close-on-click-modal="false"
    >
      <el-form label-position="top" @submit.prevent="handleCreate">
        <el-form-item label="账号（微信号规则）">
          <el-input
            v-model="form.username"
            placeholder="字母开头，6-20 位字母/数字/下划线/减号"
            maxlength="20"
          />
        </el-form-item>
        <el-form-item label="姓名">
          <el-input v-model="form.displayName" placeholder="如：张明" maxlength="50" />
        </el-form-item>
        <el-form-item label="角色">
          <el-radio-group v-model="form.role">
            <el-radio value="seller">卖家</el-radio>
            <el-radio value="admin">管理员</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="密码">
          <el-input
            v-model="form.password"
            type="password"
            show-password
            placeholder="8-20 位，含字母和数字"
            maxlength="20"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitLoading" @click="handleCreate">
          确定创建
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.page-header {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin-bottom: 16px;
}

.page-header .page-title {
  margin-bottom: 0;
}

.page-count {
  font-size: 13px;
  color: var(--text-secondary);
}

.add-btn {
  margin-left: auto;
}

:deep(.el-table) {
  --el-table-header-bg-color: var(--panel-soft);
  --el-table-border-color: var(--stroke);
  font-size: 13px;
}

:deep(.el-table th.el-table__cell) {
  height: 44px;
  background-color: var(--panel-soft);
  color: var(--text-secondary);
}
</style>
