import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Box, Typography, Grid, Card, CardContent, CardActions, Button, Chip, Dialog, DialogTitle, DialogContent, TextField, DialogActions, MenuItem, LinearProgress, IconButton } from '@mui/material'
import { Add, Edit, TrendingUp, TrendingDown } from '@mui/icons-material'
import { useNavigate } from 'react-router-dom'
import api from '../api/client'

export default function ProjectsPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [formData, setFormData] = useState({ name: '', description: '', projectType: '', clientId: '' })

  const { data: projects, isLoading } = useQuery({
    queryKey: ['projects'],
    queryFn: async () => (await api.get('/projects')).data.data,
  })

  const createMutation = useMutation({
    mutationFn: (data: any) => api.post('/projects', data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['projects'] }); setOpen(false); setFormData({ name: '', description: '', projectType: '', clientId: '' }) },
  })

  const healthColors = { green: 'success', yellow: 'warning', red: 'error' } as const

  if (isLoading) return <LinearProgress />

  return (
    <Box>
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={3}>
        <Typography variant="h4" fontWeight="bold">Projects</Typography>
        <Button variant="contained" startIcon={<Add />} onClick={() => setOpen(true)}>New Project</Button>
      </Box>

      <Grid container spacing={3}>
        {projects?.map((project: any) => (
          <Grid item xs={12} md={6} lg={4} key={project.id}>
            <Card elevation={2}>
              <CardContent>
                <Box display="flex" justifyContent="space-between" alignItems="flex-start" mb={2}>
                  <Typography variant="h6" fontWeight="medium">{project.name}</Typography>
                  <Chip label={project.healthStatus} color={healthColors[project.healthStatus as keyof typeof healthColors]} size="small" />
                </Box>
                <Typography color="textSecondary" variant="body2" mb={1}>{project.description || 'No description'}</Typography>
                <Typography variant="caption" display="block" color="textSecondary">Client: {project.client?.name}</Typography>
                <Typography variant="caption" display="block" color="textSecondary">Status: {project.status}</Typography>
              </CardContent>
              <CardActions>
                <Button size="small" onClick={() => navigate(`/projects/${project.id}`)}>View Details</Button>
                <IconButton size="small"><Edit fontSize="small" /></IconButton>
              </CardActions>
            </Card>
          </Grid>
        ))}
      </Grid>

      <Dialog open={open} onClose={() => setOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Create New Project</DialogTitle>
        <DialogContent>
          <TextField fullWidth label="Project Name" value={formData.name} onChange={(e) => setFormData({...formData, name: e.target.value})} margin="normal" required />
          <TextField fullWidth label="Description" value={formData.description} onChange={(e) => setFormData({...formData, description: e.target.value})} margin="normal" multiline rows={3} />
          <TextField fullWidth select label="Project Type" value={formData.projectType} onChange={(e) => setFormData({...formData, projectType: e.target.value})} margin="normal">
            <MenuItem value="I-140">I-140 Petition</MenuItem>
            <MenuItem value="EB-1A">EB-1A</MenuItem>
            <MenuItem value="Consulting">Consulting</MenuItem>
          </TextField>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={() => createMutation.mutate(formData)} disabled={!formData.name}>Create</Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}
