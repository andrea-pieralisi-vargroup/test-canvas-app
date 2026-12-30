import { LightningElement, wire } from 'lwc';
import userId from '@salesforce/user/Id';
import { getRecord, getFieldValue } from 'lightning/uiRecordApi';
import NAME_FIELD from '@salesforce/schema/User.Name';

export default class CanvasPocLightningOut extends LightningElement {
    @wire(getRecord, { recordId: userId, fields: [NAME_FIELD] }) user;

    get userName() {
        return this.user?.data ? getFieldValue(this.user.data, NAME_FIELD) : 'Loading…';
    }
}
