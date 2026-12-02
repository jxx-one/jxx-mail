import { defineStore } from 'pinia';
import { contactList } from '@/request/contact.js';

export const useContactStore = defineStore('contact', {
    state: () => ({
        list: [],
        loaded: false,
        loading: false,
    }),
    actions: {
        async load(force = false) {
            if (this.loading) return this.list;
            if (this.loaded && !force) return this.list;

            this.loading = true;
            try {
                this.list = await contactList() || [];
                this.loaded = true;
            } catch (e) {
                console.error(e);
            } finally {
                this.loading = false;
            }
            return this.list;
        },
        reset() {
            this.list = [];
            this.loaded = false;
            this.loading = false;
        },
    },
});
