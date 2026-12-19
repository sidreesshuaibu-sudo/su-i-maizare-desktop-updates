import React, { useState, useEffect, useMemo } from 'react';
import {
  LifeBuoy,
  MessageSquare,
  Users,
  Star,
  PhoneCall,
  CheckCircle2,
  Clock,
  AlertCircle,
  Filter,
  Search,
  Plus,
  Edit3,
  Trash2,
  User,
  ExternalLink,
  X,
  Check,
  Building2,
  ShieldCheck,
  Send,
  MessageCircle,
  Award,
  Sparkles,
} from 'lucide-react';
import {
  SupportTicket,
  SupportTicketInput,
  CustomerFeedback,
  CustomerFeedbackInput,
  Customer,
  TicketCategory,
  TicketPriority,
  TicketStatus,
} from '../types';
import {
  subscribeToSupportTickets,
  createSupportTicket,
  updateSupportTicket,
  deleteSupportTicket,
  subscribeToCustomerFeedback,
  createCustomerFeedback,
} from '../services/supportService';
import { subscribeToUserCustomers } from '../services/customerService';

interface CustomerServiceSectionProps {
  userId: string;
}

export const CustomerServiceSection: React.FC<CustomerServiceSectionProps> = ({ userId }) => {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [feedbackList, setFeedbackList] = useState<CustomerFeedback[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Filters & Search
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  // Modals
  const [isNewTicketModalOpen, setIsNewTicketModalOpen] = useState(false);
  const [editingTicket, setEditingTicket] = useState<SupportTicket | null>(null);
  const [selectedCustomerProfile, setSelectedCustomerProfile] = useState<Customer | null>(null);
  const [isFeedbackModalOpen, setIsFeedbackModalOpen] = useState(false);

  // New Ticket Form State
  const [ticketForm, setTicketForm] = useState<SupportTicketInput>({
    customerName: '',
    phoneNumber: '',
    customerId: '',
    category: 'General Inquiry',
    message: '',
    priority: 'Medium',
    status: 'Open',
    assignedStaff: 'Store Manager',
    resolutionNotes: '',
  });

  // Feedback Form State
  const [feedbackForm, setFeedbackForm] = useState<CustomerFeedbackInput>({
    customerName: '',
    phoneNumber: '',
    rating: 5,
    comments: '',
  });

  // Subscribe to Firestore Data
  useEffect(() => {
    setLoading(true);
    const unsubTickets = subscribeToSupportTickets(
      userId,
      (data) => {
        setTickets(data);
        setLoading(false);
      },
      (err) => {
        setErrorMsg(err.message);
        setLoading(false);
      }
    );

    const unsubFeedback = subscribeToCustomerFeedback(
      userId,
      (data) => setFeedbackList(data),
      (err) => console.warn('Error loading feedback:', err)
    );

    const unsubCustomers = subscribeToUserCustomers(
      userId,
      (data) => setCustomers(data),
      (err) => console.warn('Error loading customers:', err)
    );

    return () => {
      unsubTickets();
      unsubFeedback();
      unsubCustomers();
    };
  }, [userId]);

  const showToast = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(null), 3500);
  };

  // Analytics Metrics
  const metrics = useMemo(() => {
    const totalCustomersCount = customers.length;
    const openComplaints = tickets.filter((t) => t.status === 'Open' || t.status === 'Pending').length;
    const inProgressCount = tickets.filter((t) => t.status === 'In Progress').length;
    const resolvedCount = tickets.filter((t) => t.status === 'Resolved' || t.status === 'Closed').length;

    const avgRating =
      feedbackList.length > 0
        ? (feedbackList.reduce((acc, f) => acc + (f.rating || 5), 0) / feedbackList.length).toFixed(1)
        : '5.0';

    return {
      totalCustomersCount,
      openComplaints,
      inProgressCount,
      resolvedCount,
      avgRating,
      totalTickets: tickets.length,
    };
  }, [customers, tickets, feedbackList]);

  // Filtered Tickets
  const filteredTickets = useMemo(() => {
    return tickets.filter((t) => {
      const matchesSearch =
        t.customerName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        t.phoneNumber.includes(searchTerm) ||
        t.message.toLowerCase().includes(searchTerm.toLowerCase()) ||
        t.category.toLowerCase().includes(searchTerm.toLowerCase());

      const matchesStatus = statusFilter === 'all' || t.status === statusFilter;
      const matchesPriority = priorityFilter === 'all' || t.priority === priorityFilter;
      const matchesCategory = categoryFilter === 'all' || t.category === categoryFilter;

      return matchesSearch && matchesStatus && matchesPriority && matchesCategory;
    });
  }, [tickets, searchTerm, statusFilter, priorityFilter, categoryFilter]);

  const handleOpenCreateModal = () => {
    setEditingTicket(null);
    setTicketForm({
      customerName: '',
      phoneNumber: '',
      customerId: '',
      category: 'General Inquiry',
      message: '',
      priority: 'Medium',
      status: 'Open',
      assignedStaff: 'Store Manager',
      resolutionNotes: '',
    });
    setIsNewTicketModalOpen(true);
  };

  const handleOpenEditModal = (t: SupportTicket) => {
    setEditingTicket(t);
    setTicketForm({
      customerName: t.customerName,
      phoneNumber: t.phoneNumber,
      customerId: t.customerId || '',
      category: t.category,
      message: t.message,
      priority: t.priority,
      status: t.status,
      assignedStaff: t.assignedStaff,
      resolutionNotes: t.resolutionNotes || '',
    });
    setIsNewTicketModalOpen(true);
  };

  const handleSaveTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingTicket) {
        await updateSupportTicket(userId, editingTicket.id, ticketForm);
        showToast('Support ticket updated successfully!');
      } else {
        await createSupportTicket(userId, ticketForm);
        showToast('Support ticket created successfully!');
      }
      setIsNewTicketModalOpen(false);
    } catch (err: any) {
      alert('Failed to save ticket: ' + err.message);
    }
  };

  const handleDeleteTicket = async (ticketId: string) => {
    if (!confirm('Are you sure you want to delete this support ticket?')) return;
    try {
      await deleteSupportTicket(userId, ticketId);
      showToast('Ticket deleted.');
    } catch (err: any) {
      alert('Failed to delete ticket: ' + err.message);
    }
  };

  const handleQuickResolve = async (ticket: SupportTicket) => {
    try {
      await updateSupportTicket(userId, ticket.id, {
        status: 'Resolved',
        resolutionNotes: ticket.resolutionNotes || 'Resolved by staff via quick action.',
      });
      showToast('Ticket marked as resolved.');
    } catch (err: any) {
      alert('Failed to resolve ticket: ' + err.message);
    }
  };

  const handleSaveFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createCustomerFeedback(userId, feedbackForm);
      showToast('Customer feedback and rating recorded!');
      setIsFeedbackModalOpen(false);
      setFeedbackForm({ customerName: '', phoneNumber: '', rating: 5, comments: '' });
    } catch (err: any) {
      alert('Failed to save feedback: ' + err.message);
    }
  };

  // Find customer profile by name or phone
  const findCustomerProfile = (name: string, phone: string): Customer | undefined => {
    return customers.find(
      (c) =>
        c.customerName.toLowerCase() === name.toLowerCase() ||
        c.phoneNumber.replace(/\D/g, '') === phone.replace(/\D/g, '')
    );
  };

  return (
    <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-300">
      {/* Toast Alert */}
      {successMsg && (
        <div className="fixed bottom-5 right-5 z-50 bg-emerald-900 text-emerald-100 border border-emerald-600 px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2 text-xs font-bold animate-in slide-in-from-bottom duration-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Header & Title Bar */}
      <div className="bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-amber-500/25 p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center border border-amber-500/30 shadow-inner shrink-0">
            <LifeBuoy className="w-6 h-6 text-amber-500 dark:text-amber-400" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white uppercase tracking-tight">
              Customer Service &amp; Support
            </h1>
            <p className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400 mt-0.5">
              Manage support tickets, customer satisfaction ratings, profiles, and WhatsApp outreach.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsFeedbackModalOpen(true)}
            className="px-3.5 py-2 rounded-xl text-xs font-extrabold border border-amber-500/30 hover:border-amber-400 text-slate-700 dark:text-white transition-colors cursor-pointer flex items-center gap-1.5"
            style={{ backgroundColor: 'var(--bg-card-secondary, #131C38)' }}
          >
            <Star className="w-4 h-4 text-amber-400 fill-amber-400 shrink-0" />
            <span>Record Feedback</span>
          </button>

          <button
            type="button"
            onClick={handleOpenCreateModal}
            className="px-4 py-2 rounded-xl text-xs font-black bg-amber-500 hover:bg-amber-400 text-navy-950 transition-all cursor-pointer shadow-md flex items-center gap-2"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            <span>New Support Ticket</span>
          </button>
        </div>
      </div>

      {/* Analytics Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-[#0B132B] p-4 rounded-2xl border border-slate-200 dark:border-amber-500/20 shadow-sm space-y-1">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-[10px] font-extrabold uppercase tracking-wider">Total Customers</span>
            <Users className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white font-mono tabular-nums">
            {metrics.totalCustomersCount}
          </div>
          <p className="text-[10px] font-semibold text-slate-500">Registered database clients</p>
        </div>

        <div className="bg-white dark:bg-[#0B132B] p-4 rounded-2xl border border-slate-200 dark:border-amber-500/20 shadow-sm space-y-1">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-[10px] font-extrabold uppercase tracking-wider">Open Complaints</span>
            <AlertCircle className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-rose-600 dark:text-rose-400 font-mono tabular-nums">
            {metrics.openComplaints}
          </div>
          <p className="text-[10px] font-semibold text-slate-500">Require immediate attention</p>
        </div>

        <div className="bg-white dark:bg-[#0B132B] p-4 rounded-2xl border border-slate-200 dark:border-amber-500/20 shadow-sm space-y-1">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-[10px] font-extrabold uppercase tracking-wider">In Progress</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-amber-600 dark:text-amber-400 font-mono tabular-nums">
            {metrics.inProgressCount}
          </div>
          <p className="text-[10px] font-semibold text-slate-500">Under staff review</p>
        </div>

        <div className="bg-white dark:bg-[#0B132B] p-4 rounded-2xl border border-slate-200 dark:border-amber-500/20 shadow-sm space-y-1">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-[10px] font-extrabold uppercase tracking-wider">Resolved Tickets</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-emerald-600 dark:text-emerald-400 font-mono tabular-nums">
            {metrics.resolvedCount}
          </div>
          <p className="text-[10px] font-semibold text-slate-500">Closed successfully</p>
        </div>

        <div className="col-span-2 lg:col-span-1 bg-white dark:bg-[#0B132B] p-4 rounded-2xl border border-slate-200 dark:border-amber-500/20 shadow-sm space-y-1">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-[10px] font-extrabold uppercase tracking-wider">Avg Rating</span>
            <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white font-mono tabular-nums flex items-center gap-1.5">
            <span>{metrics.avgRating}</span>
            <span className="text-xs text-amber-500">/ 5.0</span>
          </div>
          <p className="text-[10px] font-semibold text-slate-500">{feedbackList.length} customer reviews</p>
        </div>
      </div>

      {/* Ticket Management Toolbar & Table */}
      <div className="bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-amber-500/25 shadow-sm overflow-hidden">
        {/* Search & Filters Header */}
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-navy-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-amber-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by customer name, phone, message or category..."
              className="w-full pl-10 pr-4 py-2 rounded-xl text-xs sm:text-sm font-bold border border-slate-300 dark:border-navy-700 bg-slate-50 dark:bg-[#070B14] text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-xl text-xs font-bold border border-slate-300 dark:border-navy-700 bg-slate-50 dark:bg-[#070B14] text-slate-900 dark:text-white"
            >
              <option value="all">All Statuses</option>
              <option value="Open">Open</option>
              <option value="Pending">Pending</option>
              <option value="In Progress">In Progress</option>
              <option value="Resolved">Resolved</option>
              <option value="Closed">Closed</option>
            </select>

            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="px-3 py-2 rounded-xl text-xs font-bold border border-slate-300 dark:border-navy-700 bg-slate-50 dark:bg-[#070B14] text-slate-900 dark:text-white"
            >
              <option value="all">All Priorities</option>
              <option value="Low">Low</option>
              <option value="Medium">Medium</option>
              <option value="High">High</option>
              <option value="Urgent">Urgent</option>
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-2 rounded-xl text-xs font-bold border border-slate-300 dark:border-navy-700 bg-slate-50 dark:bg-[#070B14] text-slate-900 dark:text-white"
            >
              <option value="all">All Categories</option>
              <option value="Fabric Quality">Fabric Quality</option>
              <option value="Delivery Issue">Delivery Issue</option>
              <option value="Billing & Invoice">Billing &amp; Invoice</option>
              <option value="Debt & Payment">Debt &amp; Payment</option>
              <option value="Custom Tailoring">Custom Tailoring</option>
              <option value="General Inquiry">General Inquiry</option>
            </select>
          </div>
        </div>

        {/* Tickets Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-slate-50 dark:bg-navy-900/80 border-b border-slate-200 dark:border-navy-800 text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Category &amp; Message</th>
                <th className="py-3 px-4">Priority</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Assigned Staff</th>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400 font-medium">
                    Loading support tickets from Firestore...
                  </td>
                </tr>
              ) : filteredTickets.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400 font-medium">
                    No support tickets found matching your search.
                  </td>
                </tr>
              ) : (
                filteredTickets.map((ticket) => {
                  const custProfile = findCustomerProfile(ticket.customerName, ticket.phoneNumber);
                  const cleanPhone = ticket.phoneNumber.replace(/\D/g, '');
                  const waUrl = `https://wa.me/${cleanPhone}?text=Hello%20${encodeURIComponent(ticket.customerName)},%20regarding%20your%20support%20ticket%20(${encodeURIComponent(ticket.category)})...`;

                  const isUrgent = ticket.priority === 'Urgent' || ticket.priority === 'High';
                  const isResolved = ticket.status === 'Resolved' || ticket.status === 'Closed';

                  return (
                    <tr
                      key={ticket.id}
                      className="hover:bg-slate-50 dark:hover:bg-navy-900/40 transition-colors group"
                    >
                      <td className="py-3 px-4">
                        <div className="space-y-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              if (custProfile) setSelectedCustomerProfile(custProfile);
                              else {
                                // Create temporary profile view
                                setSelectedCustomerProfile({
                                  id: ticket.customerId || 'temp-id',
                                  userId,
                                  customerName: ticket.customerName,
                                  phoneNumber: ticket.phoneNumber,
                                  address: 'Not specified',
                                  notice: 'Loaded from support ticket',
                                  totalPurchase: 0,
                                  outstandingDebt: 0,
                                  createdAt: ticket.createdAt,
                                  updatedAt: ticket.createdAt,
                                });
                              }
                            }}
                            className="font-black text-slate-900 dark:text-white hover:text-amber-500 text-left transition-colors cursor-pointer flex items-center gap-1.5"
                          >
                            <span>{ticket.customerName}</span>
                            <ExternalLink className="w-3 h-3 text-amber-500 opacity-60 group-hover:opacity-100" />
                          </button>
                          <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {ticket.phoneNumber}
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-4 max-w-xs">
                        <div className="space-y-1">
                          <span className="inline-block px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                            {ticket.category}
                          </span>
                          <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 font-medium">
                            {ticket.message}
                          </p>
                          {ticket.resolutionNotes && (
                            <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold italic">
                              Resolution: {ticket.resolutionNotes}
                            </p>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${
                            ticket.priority === 'Urgent'
                              ? 'bg-rose-100 dark:bg-rose-950/80 text-rose-700 dark:text-rose-400 border border-rose-300 dark:border-rose-800 animate-pulse'
                              : ticket.priority === 'High'
                              ? 'bg-amber-100 dark:bg-amber-950/80 text-amber-700 dark:text-amber-400 border border-amber-300 dark:border-amber-800'
                              : ticket.priority === 'Medium'
                              ? 'bg-blue-100 dark:bg-blue-950/80 text-blue-700 dark:text-blue-400 border border-blue-300 dark:border-blue-800'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700'
                          }`}
                        >
                          {ticket.priority}
                        </span>
                      </td>

                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${
                            isResolved
                              ? 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-800'
                              : ticket.status === 'In Progress'
                              ? 'bg-amber-100 dark:bg-amber-950/80 text-amber-700 dark:text-amber-400 border border-amber-300 dark:border-amber-800'
                              : 'bg-indigo-100 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-400 border border-indigo-300 dark:border-indigo-800'
                          }`}
                        >
                          {ticket.status}
                        </span>
                      </td>

                      <td className="py-3 px-4 font-bold text-slate-700 dark:text-slate-300 text-xs">
                        {ticket.assignedStaff}
                      </td>

                      <td className="py-3 px-4 text-[11px] font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {new Date(ticket.createdAt).toLocaleDateString()}
                      </td>

                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* WhatsApp Button */}
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors shadow-sm"
                            title="Chat on WhatsApp"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                          </a>

                          {!isResolved && (
                            <button
                              type="button"
                              onClick={() => handleQuickResolve(ticket)}
                              className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/25 transition-colors"
                              title="Mark as Resolved"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleOpenEditModal(ticket)}
                            className="p-1.5 rounded-lg bg-slate-100 dark:bg-navy-800 text-slate-700 dark:text-slate-300 hover:text-amber-500 transition-colors"
                            title="Edit Ticket"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteTicket(ticket.id)}
                            className="p-1.5 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 transition-colors"
                            title="Delete Ticket"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Customer Feedback & Ratings Summary Section */}
      <div className="bg-white dark:bg-[#0B132B] rounded-2xl border border-slate-200 dark:border-amber-500/25 p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
              <Award className="w-5 h-5 text-amber-500" />
              <span>Customer Satisfaction &amp; Feedback Log</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Recent ratings and comments submitted by patrons of SU &amp; I MAIZARE.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsFeedbackModalOpen(true)}
            className="px-3.5 py-1.5 rounded-xl text-xs font-black bg-amber-500 hover:bg-amber-400 text-navy-950 transition-all cursor-pointer shadow-sm flex items-center gap-1.5"
          >
            <Star className="w-3.5 h-3.5 fill-navy-950" />
            <span>Add Feedback</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {feedbackList.length === 0 ? (
            <div className="col-span-3 py-8 text-center text-slate-400 text-xs font-medium">
              No customer feedback recorded yet. Click Add Feedback to log patron reviews.
            </div>
          ) : (
            feedbackList.slice(0, 6).map((fb) => (
              <div
                key={fb.id}
                className="p-4 rounded-xl border border-slate-200 dark:border-navy-800 bg-slate-50 dark:bg-[#070B14] space-y-2 shadow-inner"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-slate-900 dark:text-white truncate">
                    {fb.customerName}
                  </span>
                  <div className="flex items-center gap-1 text-amber-400">
                    {Array.from({ length: fb.rating || 5 }).map((_, i) => (
                      <Star key={i} className="w-3 h-3 fill-amber-400" />
                    ))}
                  </div>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 font-medium italic">
                  "{fb.comments}"
                </p>
                <div className="text-[10px] font-mono text-slate-400 text-right">
                  {new Date(fb.createdAt).toLocaleDateString()}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* CREATE / EDIT TICKET MODAL */}
      {isNewTicketModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-950/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div
            className="relative w-full max-w-lg rounded-3xl border border-amber-500/40 shadow-2xl p-6 space-y-6"
            style={{ backgroundColor: 'var(--bg-modal, var(--bg-card, #0B132B))', color: 'var(--text-main, #F8FAFC)' }}
          >
            <div className="flex items-center justify-between border-b pb-4" style={{ borderColor: 'var(--border-subtle, rgba(212, 175, 55, 0.2))`' }}>
              <h3 className="text-base font-black uppercase tracking-wider">
                {editingTicket ? 'Edit Support Ticket' : 'Create New Support Ticket'}
              </h3>
              <button
                type="button"
                onClick={() => setIsNewTicketModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-navy-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTicket} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-300">Customer Name *</label>
                  <input
                    type="text"
                    required
                    value={ticketForm.customerName}
                    onChange={(e) => setTicketForm({ ...ticketForm, customerName: e.target.value })}
                    placeholder="e.g. Alhaji Ibrahim"
                    className="w-full px-3 py-2 rounded-xl text-xs font-bold border border-slate-700 bg-[#070B14] text-white"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-300">Phone Number *</label>
                  <input
                    type="text"
                    required
                    value={ticketForm.phoneNumber}
                    onChange={(e) => setTicketForm({ ...ticketForm, phoneNumber: e.target.value })}
                    placeholder="e.g. 08031234567"
                    className="w-full px-3 py-2 rounded-xl text-xs font-bold border border-slate-700 bg-[#070B14] text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-300">Category</label>
                  <select
                    value={ticketForm.category}
                    onChange={(e) => setTicketForm({ ...ticketForm, category: e.target.value as TicketCategory })}
                    className="w-full px-3 py-2 rounded-xl text-xs font-bold border border-slate-700 bg-[#070B14] text-white"
                  >
                    <option value="Fabric Quality">Fabric Quality</option>
                    <option value="Delivery Issue">Delivery Issue</option>
                    <option value="Billing & Invoice">Billing &amp; Invoice</option>
                    <option value="Debt & Payment">Debt &amp; Payment</option>
                    <option value="Custom Tailoring">Custom Tailoring</option>
                    <option value="General Inquiry">General Inquiry</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-300">Priority</label>
                  <select
                    value={ticketForm.priority}
                    onChange={(e) => setTicketForm({ ...ticketForm, priority: e.target.value as TicketPriority })}
                    className="w-full px-3 py-2 rounded-xl text-xs font-bold border border-slate-700 bg-[#070B14] text-white"
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                    <option value="Urgent">Urgent</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-300">Status</label>
                  <select
                    value={ticketForm.status}
                    onChange={(e) => setTicketForm({ ...ticketForm, status: e.target.value as TicketStatus })}
                    className="w-full px-3 py-2 rounded-xl text-xs font-bold border border-slate-700 bg-[#070B14] text-white"
                  >
                    <option value="Open">Open</option>
                    <option value="Pending">Pending</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Resolved">Resolved</option>
                    <option value="Closed">Closed</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-300">Issue Description / Message *</label>
                <textarea
                  required
                  rows={3}
                  value={ticketForm.message}
                  onChange={(e) => setTicketForm({ ...ticketForm, message: e.target.value })}
                  placeholder="Describe customer complaint or support request..."
                  className="w-full px-3 py-2 rounded-xl text-xs font-medium border border-slate-700 bg-[#070B14] text-white resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-300">Assigned Staff</label>
                  <input
                    type="text"
                    value={ticketForm.assignedStaff}
                    onChange={(e) => setTicketForm({ ...ticketForm, assignedStaff: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl text-xs font-bold border border-slate-700 bg-[#070B14] text-white"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-300">Resolution Notes (Optional)</label>
                  <input
                    type="text"
                    value={ticketForm.resolutionNotes || ''}
                    onChange={(e) => setTicketForm({ ...ticketForm, resolutionNotes: e.target.value })}
                    placeholder="Steps taken to resolve..."
                    className="w-full px-3 py-2 rounded-xl text-xs font-medium border border-slate-700 bg-[#070B14] text-white"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsNewTicketModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-navy-900 text-slate-300 hover:bg-navy-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2 rounded-xl text-xs font-black bg-amber-500 hover:bg-amber-400 text-navy-950 cursor-pointer shadow-md"
                >
                  {editingTicket ? 'Update Ticket' : 'Save Support Ticket'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CUSTOMER FEEDBACK MODAL */}
      {isFeedbackModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-950/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div
            className="relative w-full max-w-md rounded-3xl border border-amber-500/40 shadow-2xl p-6 space-y-6"
            style={{ backgroundColor: 'var(--bg-modal, #0B132B)', color: 'var(--text-main, #F8FAFC)' }}
          >
            <div className="flex items-center justify-between border-b pb-4 border-slate-800">
              <h3 className="text-base font-black uppercase tracking-wider flex items-center gap-2">
                <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
                <span>Record Customer Rating &amp; Review</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsFeedbackModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-navy-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveFeedback} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-300">Customer Name *</label>
                <input
                  type="text"
                  required
                  value={feedbackForm.customerName}
                  onChange={(e) => setFeedbackForm({ ...feedbackForm, customerName: e.target.value })}
                  placeholder="e.g. Hajiya Maryam Kano"
                  className="w-full px-3 py-2 rounded-xl text-xs font-bold border border-slate-700 bg-[#070B14] text-white"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-300">Phone Number *</label>
                <input
                  type="text"
                  required
                  value={feedbackForm.phoneNumber}
                  onChange={(e) => setFeedbackForm({ ...feedbackForm, phoneNumber: e.target.value })}
                  placeholder="e.g. 08061234567"
                  className="w-full px-3 py-2 rounded-xl text-xs font-bold border border-slate-700 bg-[#070B14] text-white"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-300">Satisfaction Rating (1 to 5 Stars)</label>
                <div className="flex items-center gap-3 py-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setFeedbackForm({ ...feedbackForm, rating: star })}
                      className="p-1 focus:outline-none cursor-pointer"
                    >
                      <Star
                        className={`w-6 h-6 ${
                          feedbackForm.rating >= star
                            ? 'text-amber-400 fill-amber-400'
                            : 'text-slate-600'
                        }`}
                      />
                    </button>
                  ))}
                  <span className="font-mono font-black text-amber-400 text-sm ml-2">
                    {feedbackForm.rating} / 5
                  </span>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-300">Comments / Review *</label>
                <textarea
                  required
                  rows={3}
                  value={feedbackForm.comments}
                  onChange={(e) => setFeedbackForm({ ...feedbackForm, comments: e.target.value })}
                  placeholder="Customer feedback notes..."
                  className="w-full px-3 py-2 rounded-xl text-xs font-medium border border-slate-700 bg-[#070B14] text-white resize-none"
                />
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsFeedbackModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-navy-900 text-slate-300 hover:bg-navy-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2 rounded-xl text-xs font-black bg-amber-500 hover:bg-amber-400 text-navy-950 cursor-pointer shadow-md"
                >
                  Save Feedback
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CUSTOMER PROFILE & CONVERSATIONS MODAL */}
      {selectedCustomerProfile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-950/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div
            className="relative w-full max-w-xl rounded-3xl border border-amber-500/40 shadow-2xl p-6 space-y-6 max-h-[90vh] overflow-y-auto custom-scrollbar"
            style={{ backgroundColor: 'var(--bg-modal, #0B132B)', color: 'var(--text-main, #F8FAFC)' }}
          >
            <div className="flex items-center justify-between border-b pb-4 border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center border border-amber-500/30">
                  <User className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white uppercase tracking-tight">
                    {selectedCustomerProfile.customerName}
                  </h3>
                  <p className="text-xs text-amber-400 font-bold font-mono">
                    {selectedCustomerProfile.phoneNumber}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCustomerProfile(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-navy-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              {/* Financial Metrics */}
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-[#070B14] border border-slate-800 space-y-1">
                  <span className="text-[10px] font-extrabold uppercase text-slate-400">Total Purchases</span>
                  <div className="text-lg font-black text-emerald-400 font-mono tabular-nums">
                    ₦{(selectedCustomerProfile.totalPurchase || 0).toLocaleString()}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#070B14] border border-slate-800 space-y-1">
                  <span className="text-[10px] font-extrabold uppercase text-slate-400">Outstanding Debt</span>
                  <div className="text-lg font-black text-rose-400 font-mono tabular-nums">
                    ₦{(selectedCustomerProfile.outstandingDebt || 0).toLocaleString()}
                  </div>
                </div>
              </div>

              {/* Contact & Address */}
              <div className="p-4 rounded-xl bg-[#070B14] border border-slate-800 space-y-2">
                <div className="text-xs font-bold text-amber-400 uppercase tracking-wider">Customer Details</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-slate-400 block">Address:</span>
                    <span className="font-semibold text-white">{selectedCustomerProfile.address || 'Not specified'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Notes / Notice:</span>
                    <span className="font-semibold text-white">{selectedCustomerProfile.notice || 'None'}</span>
                  </div>
                </div>

                <div className="pt-2">
                  <a
                    href={`https://wa.me/${selectedCustomerProfile.phoneNumber.replace(/\D/g, '')}?text=Hello%20${encodeURIComponent(selectedCustomerProfile.customerName)},%20greeting%20from%20SU%20&%20I%20MAIZARE!`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition-colors shadow-sm"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Open WhatsApp Chat</span>
                  </a>
                </div>
              </div>

              {/* Previous Support Conversations / Tickets for this customer */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-amber-400 uppercase tracking-wider">
                  Support Ticket History
                </div>
                <div className="space-y-2 max-h-48 overflow-y-auto custom-scrollbar">
                  {tickets.filter(
                    (t) =>
                      t.customerName.toLowerCase() === selectedCustomerProfile.customerName.toLowerCase() ||
                      t.phoneNumber.replace(/\D/g, '') === selectedCustomerProfile.phoneNumber.replace(/\D/g, '')
                  ).length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-400 bg-[#070B14] rounded-xl border border-slate-800">
                      No support tickets logged for this customer.
                    </div>
                  ) : (
                    tickets
                      .filter(
                        (t) =>
                          t.customerName.toLowerCase() === selectedCustomerProfile.customerName.toLowerCase() ||
                          t.phoneNumber.replace(/\D/g, '') === selectedCustomerProfile.phoneNumber.replace(/\D/g, '')
                      )
                      .map((t) => (
                        <div
                          key={t.id}
                          className="p-3 rounded-xl bg-[#070B14] border border-slate-800 space-y-1 text-xs"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-black text-amber-400">{t.category}</span>
                            <span className="px-2 py-0.5 rounded text-[9px] font-black uppercase bg-amber-500/20 text-amber-300">
                              {t.status}
                            </span>
                          </div>
                          <p className="text-slate-300 font-medium">{t.message}</p>
                          {t.resolutionNotes && (
                            <p className="text-emerald-400 italic text-[11px]">Resolution: {t.resolutionNotes}</p>
                          )}
                        </div>
                      ))
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-4 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setSelectedCustomerProfile(null)}
                className="px-6 py-2 rounded-xl text-xs font-black bg-amber-500 hover:bg-amber-400 text-navy-950 cursor-pointer shadow-md"
              >
                Close Profile
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
