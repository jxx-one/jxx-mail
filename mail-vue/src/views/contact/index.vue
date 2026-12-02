<template>
  <div class="contact-box">
    <div class="header-actions">
      <div class="header-title">{{ $t('contacts') }}</div>
      <div class="search">
        <el-input v-model="keyword" class="search-input" :placeholder="$t('searchContacts')" clearable>
          <template #prefix>
            <Icon icon="material-symbols:search" width="18" height="18"/>
          </template>
        </el-input>
      </div>
      <el-button type="primary" @click="openEdit()">
        <Icon icon="material-symbols:person-add-outline" width="18" height="18" style="margin-right: 4px"/>
        {{ $t('addContact') }}
      </el-button>
    </div>

    <div class="table-wrap">
      <el-table
          v-loading="contactStore.loading"
          :data="filtered"
          height="100%"
          :empty-text="keyword ? $t('noSearchResults') : $t('noContacts')"
      >
        <el-table-column :label="$t('contactName')" min-width="160">
          <template #default="props">
            <span class="contact-name">{{ props.row.name || '-' }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="email" :label="$t('contactEmail')" min-width="240" show-overflow-tooltip/>
        <el-table-column :label="$t('actions')" width="140">
          <template #default="props">
            <el-button link type="primary" @click="openEdit(props.row)">{{ $t('edit') }}</el-button>
            <el-button link type="danger" @click="remove(props.row)">{{ $t('delete') }}</el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <el-dialog
        v-model="dialogVisible"
        :title="editing ? $t('editContact') : $t('addContact')"
        width="420px"
        append-to-body
    >
      <el-form label-position="top" @submit.prevent>
        <el-form-item :label="$t('contactName')">
          <el-input
              v-model="form.name"
              :placeholder="$t('contactNamePlaceholder')"
              maxlength="100"
              @keyup.enter="save"
          />
        </el-form-item>
        <el-form-item :label="$t('contactEmail')" required>
          <el-input
              v-model="form.email"
              :placeholder="$t('contactEmailPlaceholder')"
              @keyup.enter="save"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">{{ $t('cancel') }}</el-button>
        <el-button type="primary" :loading="saving" @click="save">{{ $t('confirm') }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import {computed, onMounted, reactive, ref} from 'vue';
import {Icon} from '@iconify/vue';
import {ElMessage, ElMessageBox} from 'element-plus';
import {useI18n} from 'vue-i18n';
import {useContactStore} from '@/store/contact.js';
import {contactDelete, contactSave} from '@/request/contact.js';
import {isEmail} from '@/utils/verify-utils.js';

defineOptions({
  name: 'contact'
})

const {t} = useI18n();
const contactStore = useContactStore();
const keyword = ref('');
const dialogVisible = ref(false);
const saving = ref(false);
const editing = ref(null);
const form = reactive({
  name: '',
  email: ''
});

const filtered = computed(() => {
  const q = keyword.value.trim().toLowerCase();
  const list = contactStore.list || [];
  if (!q) {
    return list;
  }
  return list.filter(item =>
      String(item.email || '').toLowerCase().includes(q) ||
      String(item.name || '').toLowerCase().includes(q)
  );
});

onMounted(() => {
  contactStore.load(true);
});

function openEdit(row = null) {
  editing.value = row;
  form.name = row?.name || '';
  form.email = row?.email || '';
  dialogVisible.value = true;
}

async function save() {
  const name = form.name.trim();
  const email = form.email.trim();

  if (!isEmail(email)) {
    ElMessage.error(t('notEmailMsg'));
    return;
  }
  if (name.length > 100) {
    ElMessage.error(t('contactNameTooLong'));
    return;
  }

  saving.value = true;
  try {
    await contactSave({
      contactId: editing.value?.contactId,
      name,
      email
    });
    dialogVisible.value = false;
    await contactStore.load(true);
    ElMessage.success(t('contactSaved'));
  } catch (e) {
    console.error(e);
  } finally {
    saving.value = false;
  }
}

async function remove(row) {
  try {
    await ElMessageBox.confirm(t('deleteContactConfirm', {email: row.email}), t('confirm'), {
      confirmButtonText: t('confirm'),
      cancelButtonText: t('cancel'),
      type: 'warning'
    });
    await contactDelete(row.contactId);
    await contactStore.load(true);
    ElMessage.success(t('contactDeleted'));
  } catch (e) {
    if (e !== 'cancel' && e !== 'close') {
      console.error(e);
    }
  }
}
</script>

<style scoped lang="scss">
.contact-box {
  height: 100%;
  display: flex;
  flex-direction: column;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px 15px;
  box-shadow: var(--header-actions-border);
}

.header-title {
  font-size: 18px;
  font-weight: 600;
  white-space: nowrap;
}

.search {
  margin-left: auto;

  .search-input {
    width: 260px;
  }
}

.table-wrap {
  flex: 1;
  min-height: 0;
  padding: 0 15px 15px;
}

.contact-name {
  font-weight: 500;
}

@media (max-width: 767px) {
  .header-actions {
    flex-wrap: wrap;
    gap: 10px;
  }

  .search {
    margin-left: 0;
    width: 100%;

    .search-input {
      width: 100%;
    }
  }

  .table-wrap {
    padding: 0 8px 8px;
  }
}
</style>
