import React from 'react';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { Play, Edit2, Trash2 } from 'lucide-react';

const RoutineCard = ({ routine, onStart, onEdit, onDelete }) => {
  return (
    <Card className="p-5 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 group">
      <div className="w-full md:w-auto">
        <h3 className="text-xl font-bold tracking-tight uppercase group-hover:text-accent transition-colors">{routine.name}</h3>
        <p className="text-xs text-white/40 font-bold uppercase tracking-widest mt-1">
          {routine.exercises?.length || 0} Ejercicios
        </p>
      </div>
      <div className="flex gap-2 w-full md:w-auto mt-4 md:mt-0">
        <Button 
          variant="secondary" 
          onClick={() => onStart(routine)} 
          className="flex-1 md:flex-none border-white/10"
          icon={Play}
        >
          INICIAR
        </Button>
        <Button 
          variant="ghost" 
          onClick={() => onEdit(routine)}
          className="text-white/50 hover:bg-white/10 hover:text-white transition-colors flex-shrink-0"
          icon={Edit2}
        />
        <Button 
          variant="ghost" 
          onClick={() => onDelete(routine.id)}
          className="text-red-500/50 hover:bg-red-500/10 hover:text-red-500 transition-colors flex-shrink-0"
          icon={Trash2}
        />
      </div>
    </Card>
  );
};

export default RoutineCard;
