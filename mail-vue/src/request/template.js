import http from '@/axios/index.js';

export function templateList() {
    return http.get('/template/list');
}

export function templateDetail(templateId) {
    return http.get('/template/detail', {params: {templateId}});
}

export function templateSave(data) {
    return http.post('/template/save', data);
}

export function templateRename(templateId, name) {
    return http.post('/template/rename', {templateId, name});
}

export function templateDelete(templateId) {
    return http.delete('/template/delete', {params: {templateId}});
}
