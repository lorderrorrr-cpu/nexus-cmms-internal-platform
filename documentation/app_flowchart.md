flowchart TD
  Start[Launch App] --> AuthCheck{User Authenticated?}
  AuthCheck -- No --> Login[Login Signup]
  AuthCheck -- Yes --> RoleCheck{User Role?}
  RoleCheck -- Admin --> AdminDashboard[Admin Dashboard]
  RoleCheck -- Supervisor --> SupervisorDashboard[Supervisor Dashboard]
  RoleCheck -- Technician --> TechnicianDashboard[Technician Dashboard]
  RoleCheck -- Viewer --> ViewerDashboard[Viewer Dashboard]
  AdminDashboard --> ManageMasterData[Master Data Management]
  AdminDashboard --> BuildForms[Dynamic Form Builder]
  AdminDashboard --> ConfigureTickets[Ticketing Configuration]
  SupervisorDashboard --> ViewTickets[View Assign Tickets]
  ViewTickets --> AssignTicket[Assign Ticket]
  AssignTicket --> ViewAssignedTickets[View Assigned Tickets]
  TechnicianDashboard --> ViewAssignedTickets
  ViewAssignedTickets --> FillForm[Fill Out Checklist]
  FillForm --> SubmitForm[Submit Form]
  SubmitForm --> SupervisorReview{Supervisor Reviews?}
  SupervisorReview -- Approve --> GeneratePDF[Jobcard PDF Generation]
  SupervisorReview -- Reject --> ViewAssignedTickets
  GeneratePDF --> End[Return to Dashboard]