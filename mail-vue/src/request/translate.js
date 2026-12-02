import http from '@/axios/index.js';

export function translateConfig() {
    return http.get('/email/translate/config');
}

export function translateEmail(emailId, data) {
    return http.post('/email/translate', {emailId, ...data});
}
