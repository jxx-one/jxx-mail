import http from '@/axios/index.js';

export function contactList() {
    return http.get('/contact/list');
}

export function contactSave(data) {
    return http.post('/contact/save', data);
}

export function contactDelete(contactId) {
    return http.delete('/contact/delete', {params: {contactId}});
}
