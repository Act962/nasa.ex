-- Mensagem ao cliente travada para envio (spec 0185): só vira SENT depois que o WhatsApp aceita.
ALTER TYPE "AppointmentMessageStatus" ADD VALUE 'SENDING' AFTER 'SCHEDULED';
