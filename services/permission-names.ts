export const PERMISSIONS = {
  estate: {
    agency: {
      create: 'estate.agency.create',
      modify: 'estate.agency.modify',
      dropInitiate: 'estate.agency.drop.initiate',
      dropConfirm: 'estate.agency.drop.confirm',
    },
    mortgageRequests: {
      create: 'estate.mortgage.requests.create',
      view: 'estate.mortgage.requests.view',
      assign: 'estate.mortgage.requests.assign',
      serve: 'estate.mortgage.requests.serve',
      drop: 'estate.mortgage.requests.drop',
    },
    property: {
      create: 'estate.property.create',
      update: 'estate.property.update',
      drop: 'estate.property.drop',
      transfer: 'estate.property.transfer',
      view: 'estate.property.view',
      convertToListing: 'estate.property.convert.toListing',
      duplicate: 'estate.property.duplicate',
    },
    listings: {
      create: 'estate.listings.create',
      view: 'estate.listings.view',
      viewOwners: 'estate.listings.view_owners',
      viewLeads: 'estate.listings.view_leads',
      viewLog: 'estate.listings.view_log',
      edit: 'estate.listings.edit',
      editOwner: 'estate.listings.edit_owner',
      editRepresentatives: 'estate.listings.edit_representatives',
      transfer: 'estate.listings.transfer',
      drop: 'estate.listing.drop',
      approvalView: 'estate.listing.approval.view',
      approvalUpdate: 'estate.listing.approval.update',
      duplicate: 'estate.listing.duplicate',
    },
    requirement: {
      create: 'estate.requirement.create',
      view: 'estate.requirement.view',
      update: 'estate.requirement.update',
    },
  },
  crm: {
    lead: {
      create: 'crm.lead.create',
      view: 'crm.lead.view',
      activityView: 'crm.lead.activity.view',
      assignment: 'crm.lead.assignment',
      assignmentRemoveSelf: 'crm.lead.assignment.removeSelf',
      activityAdd: 'crm.lead.activity.add',
      todoAdd: 'crm.lead.todo.add',
      remainderAdd: 'crm.lead.remainder.add',
      archieve: 'crm.lead.archieve',
    },
    baseLead: {
      view: 'crm.baseLead.view',
      leadsView: 'crm.baseLead.leads.view',
      leadsActivityView: 'crm.baseLead.leads.activity.view',
      leadsActivityAdd: 'crm.baseLead.leads.activity.add',
    },
  },
  public: {
    propertyInquire: 'public.property.inquire',
  },
  manage: {
    accountView: 'estate.account.view',
    accountUpdate: 'estate.account.update',
    accountUpdateDelete: 'estate.account.update.delete',
    accountUpdateDeactivate: 'estate.account.update.deactivate',
    agentMapView: 'estate.agency.agent_map.view',
    analyticsView: 'estate.analytics.view',
    dashboardView: 'estate.dashboard.view',
    intelligenceListingsView: 'estate.intelligence.listings.view',
    notificationView: 'estate.notification.view',
    locationsManage: 'estate.locations.manage',
    propertyCollectionSelfView: 'estate.property_collection.self.view',
    selfReviewsView: 'estate.reviews.self.view',
  },
  root: {
    listingsView: 'root.listings.view',
    propertyLog: 'root.property.log',
  },
} as const;

type PermissionValue<T> = T extends string ? T : T extends object ? PermissionValue<T[keyof T]> : never;

export type PermissionName = PermissionValue<typeof PERMISSIONS>;
