import React, { createContext, useContext, useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';

const TenantContext = createContext(null);

export function TenantProvider({ children }) {
  const [currentTenant, setCurrentTenant] = useState(null);
  const [tenants, setTenants] = useState([]);
  const [memberships, setMemberships] = useState([]);
  const [failure, setFailure] = useState(false);
  const userRole = memberships.find(r => r.tenant_id === currentTenant?.id)?.role ?? null;
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadTenantData();
  }, []);

  const loadTenantData = async () => {
    try {
      const user = await base44.auth.me();
      const roles = await base44.entities.UserTenantRole.filter({ user_id: user.id });
      
      setFailure(false);
      setMemberships(roles);
      setTenants([]);
      setCurrentTenant(null);
      if (roles.length > 0) {
        const tenantIds = [...new Set(roles.map(r => r.tenant_id))];
        const allTenants = await base44.entities.Tenant.list();
        const userTenants = allTenants.filter(t => t.status !== 'suspended' && tenantIds.includes(t.id));
        setTenants(userTenants);
        
        const savedTenantId = localStorage.getItem('currentTenantId');
        const activeTenant = userTenants.find(t => t.id === savedTenantId) || userTenants[0];
        
        if (activeTenant) {
          setCurrentTenant(activeTenant);

        }
      }
    } catch (e) {
      setFailure(true);
      console.error('Failed to load tenant data:', e);
    } finally {
      setLoading(false);
    }
  };

  const switchTenant = (tenant) => {
    if (!tenants.some(t => t.id === tenant?.id)) return;
    setCurrentTenant(tenant);
    localStorage.setItem('currentTenantId', tenant.id);
  };

  if (failure) return <div role="alert" className="p-8 text-center">Podjetja ni mogoče naložiti. <button className="text-blue-700 underline" onClick={loadTenantData}>Poskusi znova</button></div>;
  if (loading) return <div role="status" className="p-8 text-center">Nalagam podjetje …</div>;
  return (
    <TenantContext.Provider value={{ 
      currentTenant, tenants, userRole, loading, 
      switchTenant, refreshTenants: loadTenantData 
    }}>
      <React.Fragment key={currentTenant?.id || 'empty'}>{children}</React.Fragment>
    </TenantContext.Provider>
  );
}

export function useTenant() {
  return useContext(TenantContext);
}

export default TenantContext;