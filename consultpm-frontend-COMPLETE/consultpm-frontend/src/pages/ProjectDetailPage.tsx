import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Box, Typography, Card, CardContent, Chip, Grid, Tab, Tabs, LinearProgress, Alert } from '@mui/material'
import { useState } from 'react'
import api from '../api/client'

export default function ProjectDetailPage() {
  const { id } = useParams()
  const [tab, setTab] = useState(0)

  const { data: project, isLoading } = useQuery({
    queryKey: ['project', id],
    queryFn: async () => (await api.get(`/projects/${id}`)).data.data,
  })

  const { data: stats } = useQuery({
    queryKey: ['project-stats', id],
    queryFn: async () => (await api.get(`/projects/${id}/statistics`)).data.data,
  })

  if (isLoading) return <LinearProgress />
  if (!project) return <Alert severity="error">Project not found</Alert>

  return (
    <Box>
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={3}>
        <Box>
          <Typography variant="h4" fontWeight="bold">{project.name}</Typography>
          <Typography color="textSecondary">{project.client?.name}</Typography>
        </Box>
        <Chip label={project.healthStatus} color={project.healthStatus === 'green' ? 'success' : project.healthStatus === 'yellow' ? 'warning' : 'error'} />
      </Box>

      <Tabs value={tab} onChange={(e, v) => setTab(v)} sx={{ mb: 3 }}>
        <Tab label="Overview" />
        <Tab label="Tasks" />
        <Tab label="Documents" />
      </Tabs>

      {tab === 0 && (
        <Grid container spacing={3}>
          <Grid item xs={12} md={8}>
            <Card>
              <CardContent>
                <Typography variant="h6" mb={2}>Project Details</Typography>
                <Typography><strong>Description:</strong> {project.description || 'N/A'}</Typography>
                <Typography><strong>Type:</strong> {project.projectType || 'N/A'}</Typography>
                <Typography><strong>Status:</strong> {project.status}</Typography>
                <Typography><strong>Start Date:</strong> {project.startDate ? new Date(project.startDate).toLocaleDateString() : 'N/A'}</Typography>
                <Typography><strong>Target End:</strong> {project.targetEndDate ? new Date(project.targetEndDate).toLocaleDateString() : 'N/A'}</Typography>
                <Typography><strong>Owner:</strong> {project.owner ? `${project.owner.firstName} ${project.owner.lastName}` : 'Unassigned'}</Typography>
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} md={4}>
            <Card>
              <CardContent>
                <Typography variant="h6" mb={2}>Statistics</Typography>
                {stats && (
                  <>
                    <Typography>Total Tasks: {stats.totalTasks}</Typography>
                    <Typography>Completed: {stats.completedTasks}</Typography>
                    <Typography>Overdue: {stats.overdueTasks}</Typography>
                    <Typography>Active: {stats.activeTasks}</Typography>
                    <Typography sx={{ mt: 2 }}>Documents: {stats.totalDocuments}</Typography>
                    <Typography>Pending Approval: {stats.documentsPendingApproval}</Typography>
                  </>
                )}
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      )}

      {tab === 1 && <Typography>Task list will appear here</Typography>}
      {tab === 2 && <Typography>Document list will appear here</Typography>}
    </Box>
  )
}
